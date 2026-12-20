import { getItem, localFile, readProgress, writeProgress } from '/offline-store.js';

const video = document.getElementById('offline-video');
const status = document.getElementById('offline-status');
const id = new URL(location.href).searchParams.get('id');
let videoUrl;
let imageUrl;
let lastSave = 0;
let restored = false;

function save() {
  if (!restored || !Number.isFinite(video.duration) || video.duration <= 0) return;
  try {
    writeProgress(id, video.currentTime, video.duration);
    lastSave = Date.now();
  } catch { status.textContent = 'Playback position could not be saved. Check available storage.'; }
}

try {
  const item = getItem(id);
  if (!item || item.state !== 'ready') throw new Error('This download is not ready on this device. Open Downloads to choose a saved lesson.');
  const file = await localFile(id);
  if (file.size !== item.size) throw new Error('This download is incomplete. Download the lesson again while online.');
  document.getElementById('offline-title').textContent = item.title;
  document.getElementById('offline-course').textContent = item.course;
  document.title = item.title + ' — Offline';
  video.addEventListener('loadedmetadata', () => {
    const progress = readProgress(id);
    if (progress.position > 0 && progress.position < video.duration * 0.95) video.currentTime = progress.position;
    restored = true;
    status.textContent = 'Ready to play from this device. No connection needed.';
  }, { once: true });
  video.addEventListener('error', () => {
    status.textContent = 'This video could not be played. Its format may not be supported on this device.';
  });
  videoUrl = URL.createObjectURL(file.slice(0, file.size, item.mime));
  video.src = videoUrl;
  video.load();
  if (item.imageMime) {
    try {
      const image = await localFile(id, true);
      imageUrl = URL.createObjectURL(image.slice(0, image.size, item.imageMime));
      video.poster = imageUrl;
    } catch { /* Video remains playable without a poster. */ }
  }
  video.addEventListener('timeupdate', () => { if (Date.now() - lastSave > 2000) save(); });
  video.addEventListener('pause', save);
  video.addEventListener('ended', save);
  window.addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') save(); });
} catch (error) {
  status.textContent = error.message || 'Could not open this download.';
  video.hidden = true;
}

// Revoke when leaving for good, but retain URLs when the page enters the back/forward cache.
window.addEventListener('pagehide', event => {
  if (event.persisted) return;
  if (videoUrl) URL.revokeObjectURL(videoUrl);
  if (imageUrl) URL.revokeObjectURL(imageUrl);
});
