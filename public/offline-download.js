import { prepareOffline } from '/offline-register.js';
import { videoId, isReady, saveDownload, formatBytes } from '/offline-store.js';

const button = document.getElementById('save-offline');
const cancel = document.getElementById('cancel-download');
const status = document.getElementById('download-status');
let controller;

async function refreshButton() {
  const ready = await isReady(await videoId(button.dataset.path));
  button.disabled = ready;
  button.textContent = ready ? 'Saved offline' : 'Save offline';
  if (ready) status.textContent = 'Ready offline. Open Downloads to watch on this device.';
}
refreshButton().catch(() => {});

cancel.addEventListener('click', () => controller?.abort());
button.addEventListener('click', async () => {
  button.disabled = true;
  controller = new AbortController();
  cancel.hidden = false;
  status.textContent = 'Preparing offline download. Keep this page open.';
  const persist = navigator.storage?.persist?.().catch(() => false);
  try {
    await prepareOffline();
    await persist;
    let lastUpdate = 0;
    await saveDownload(button.dataset, controller.signal, (received, total) => {
      if (Date.now() - lastUpdate < 300) return;
      lastUpdate = Date.now();
      status.textContent = total
        ? `Downloading ${Math.floor(received / total * 100)}% · ${formatBytes(received)} of ${formatBytes(total)}. Keep this page open.`
        : `Downloading ${formatBytes(received)}. Keep this page open.`;
    });
    await refreshButton();
  } catch (error) {
    status.textContent = error.name === 'AbortError' ? 'Download canceled.'
      : error.name === 'QuotaExceededError' ? 'Storage is full. Remove downloads and try again.'
      : error.message || 'Download failed. Please try again.';
    button.disabled = false;
  } finally {
    cancel.hidden = true;
    controller = null;
  }
});

window.addEventListener('beforeunload', event => {
  if (!controller) return;
  event.preventDefault();
  event.returnValue = '';
});
