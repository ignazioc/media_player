const ITEM_PREFIX = 'media-player:download:';
const PROGRESS_PREFIX = 'media-player:local-progress:';
const DIRECTORY = 'media-player-downloads';

export const formatBytes = bytes => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

export async function videoId(path) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(path));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

function itemKey(id) {
  if (!/^[a-f0-9]{64}$/.test(id)) throw new Error('Invalid download');
  return ITEM_PREFIX + id;
}

export function getItem(id) {
  const value = localStorage.getItem(itemKey(id));
  return value ? JSON.parse(value) : null;
}

export function listItems() {
  const items = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key?.startsWith(ITEM_PREFIX)) continue;
    try { items.push(JSON.parse(localStorage.getItem(key))); } catch { /* Skip malformed entries. */ }
  }
  return items.sort((a, b) => b.savedAt - a.savedAt);
}

export function readProgress(id) {
  try { return JSON.parse(localStorage.getItem(PROGRESS_PREFIX + id)) || { position: 0, duration: 0 }; }
  catch { return { position: 0, duration: 0 }; }
}

export function writeProgress(id, position, duration) {
  localStorage.setItem(PROGRESS_PREFIX + id, JSON.stringify({ position, duration }));
}

async function directory() {
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle(DIRECTORY, { create: true });
}

export async function localFile(id, image = false) {
  itemKey(id);
  const dir = await directory();
  return (await dir.getFileHandle(id + (image ? '.image' : '.video'))).getFile();
}

export async function isReady(id) {
  try {
    const item = getItem(id);
    return !!item && item.state === 'ready' && item.size > 0 && (await localFile(id)).size === item.size;
  } catch { return false; }
}

export function withVideoLock(id, action) {
  return navigator.locks
    ? navigator.locks.request('media-download-' + id, { ifAvailable: true }, lock => {
      if (!lock) throw new Error('This video is being changed in another tab. Please wait.');
      return action();
    })
    : action();
}

export async function removeDownload(id) {
  const dir = await directory();
  for (const suffix of ['.video', '.image']) {
    try { await dir.removeEntry(id + suffix); }
    catch (error) { if (error.name !== 'NotFoundError') throw error; }
  }
  localStorage.removeItem(itemKey(id));
  // Watch history survives removal of a downloaded copy.
}

export async function saveDownload(details, signal, onProgress) {
  const id = await videoId(details.path);
  return withVideoLock(id, async () => {
    if (await isReady(id)) return getItem(id);
    await removeDownload(id); // Clean up any previous interrupted attempt for this lesson.
    const dir = await directory();
    // Keep an entry for interrupted downloads so they can be removed after a force quit.
    localStorage.setItem(itemKey(id), JSON.stringify({ id, path: details.path, title: details.title,
      course: details.course, size: 0, state: 'downloading', savedAt: Date.now() }));
    let reader;
    let writer;
    let response;
    try {
      response = await fetch(details.src, { signal, cache: 'no-store' });
      if (response.status !== 200 || !response.body || !response.headers.get('Content-Type')?.startsWith('video/')) {
        throw new Error('The server did not return a complete video. Please reconnect and try again.');
      }
      const total = Number(response.headers.get('Content-Length')) || 0;
      if (navigator.storage.estimate) {
        const estimate = await navigator.storage.estimate();
        if (total && estimate.quota && total > estimate.quota - (estimate.usage || 0)) {
          throw new Error('Not enough storage. Remove some downloads and try again.');
        }
      }
      const handle = await dir.getFileHandle(id + '.video', { create: true });
      if (!handle.createWritable) throw new Error('This browser cannot save offline videos. Update iOS and use Safari.');
      writer = await handle.createWritable();
      reader = response.body.getReader();
      let received = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        signal.throwIfAborted();
        // Write each chunk directly to storage rather than buffering a whole lesson in memory.
        await writer.write(value);
        received += value.byteLength;
        onProgress(received, total);
      }
      if (!received || (total && received !== total)) throw new Error('Download was incomplete. Please try again.');
      await writer.close();
      writer = null;
      if ((await localFile(id)).size !== received) throw new Error('Could not verify the downloaded video.');

      let imageMime = '';
      try {
        const image = await fetch(details.image, { signal });
        if (image.ok && image.headers.get('Content-Type')?.startsWith('image/')) {
          const blob = await image.blob();
          const imageWriter = await (await dir.getFileHandle(id + '.image', { create: true })).createWritable();
          try { await imageWriter.write(blob); await imageWriter.close(); }
          catch (error) { await imageWriter.abort().catch(() => {}); throw error; }
          imageMime = blob.type;
        }
      } catch (error) {
        if (signal.aborted) throw error;
        // A missing thumbnail must not discard a successfully downloaded lesson.
      }
      signal.throwIfAborted();
      const item = { id, path: details.path, title: details.title, course: details.course,
        mime: response.headers.get('Content-Type'), imageMime, size: received, state: 'ready', savedAt: Date.now() };
      localStorage.setItem(itemKey(id), JSON.stringify(item));
      return item;
    } catch (error) {
      await reader?.cancel().catch(() => {});
      if (!reader) await response?.body?.cancel().catch(() => {});
      await writer?.abort().catch(() => {});
      await removeDownload(id);
      throw error;
    } finally {
      reader?.releaseLock();
    }
  });
}
