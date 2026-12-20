import { listItems, localFile, isReady, readProgress, writeProgress, removeDownload, withVideoLock, formatBytes } from '/offline-store.js';

const list = document.getElementById('offline-list');
const status = document.getElementById('offline-status');
const urls = [];
let rendering = false;

function node(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  if (text) element.textContent = text;
  return element;
}

async function render() {
  if (rendering) return;
  rendering = true;
  try {
    urls.splice(0).forEach(url => URL.revokeObjectURL(url));
    list.replaceChildren();
    const items = listItems();
    status.textContent = items.length ? '' : 'No downloads yet. Open a lesson while online and tap Save offline.';
    for (const item of items) {
      const ready = await isReady(item.id);
      const progress = readProgress(item.id);
      const percent = progress.duration ? Math.min(100, Math.round(progress.position / progress.duration * 100)) : 0;
      const card = node('article', 'offline-card');
      const link = node(ready ? 'a' : 'div', 'offline-card-main');
      if (ready) link.href = '/offline-watch?id=' + item.id;
      const image = node('img', 'offline-thumb');
      image.alt = '';
      image.src = '/favicon.svg';
      if (item.imageMime && ready) {
        try {
          image.src = URL.createObjectURL((await localFile(item.id, true)).slice(0, undefined, item.imageMime));
          urls.push(image.src);
        } catch { /* Fall back to the bundled icon. */ }
      }
      const info = node('div', 'offline-card-info');
      info.append(node('p', 'offline-course', item.course), node('h2', 'video-title', item.title),
        node('p', 'offline-note', ready ? `${formatBytes(item.size)} · ${percent}% watched · Ready offline` : 'Download is missing. Remove this entry and download the lesson again.'));
      const bar = node('progress', 'offline-progress');
      bar.max = 100;
      bar.value = percent;
      bar.setAttribute('aria-label', 'Watch progress');
      info.append(bar);
      link.append(image, info);
      const actions = node('div', 'download-actions');
      const reset = node('button', 'btn btn-secondary', 'Mark as never watched');
      reset.type = 'button';
      reset.addEventListener('click', async () => {
        try { writeProgress(item.id, 0, 0); await render(); }
        catch { status.textContent = 'Could not reset progress. Please try again.'; }
      });
      const remove = node('button', 'btn btn-secondary', 'Remove download');
      remove.type = 'button';
      remove.addEventListener('click', async () => {
        remove.disabled = true;
        try {
          await withVideoLock(item.id, () => removeDownload(item.id));
          await render();
          status.textContent = 'Download removed. Your local watch history was kept.';
        } catch (error) { status.textContent = error.message; remove.disabled = false; }
      });
      actions.append(reset, remove);
      card.append(link, actions);
      list.append(card);
    }
    const persistent = await navigator.storage?.persisted?.();
    document.getElementById('offline-storage').textContent =
      `${items.length} download${items.length === 1 ? '' : 's'} · ${formatBytes(items.reduce((sum, item) => sum + item.size, 0))} of video. ` +
      (persistent ? 'Persistent storage granted.' : 'Storage is best effort; the browser may remove local data.');
  } catch (error) {
    status.textContent = error.message || 'Could not read local downloads.';
  } finally { rendering = false; }
}

window.addEventListener('pageshow', render);
window.addEventListener('storage', render);
render();
