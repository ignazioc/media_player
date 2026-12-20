export async function prepareOffline() {
  if (!isSecureContext || !('serviceWorker' in navigator) || !navigator.storage?.getDirectory) {
    throw new Error('Offline downloads need HTTPS and a browser with local file storage. Open this site in an up-to-date Safari.');
  }
  await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
  let timeout;
  try {
    await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error('Offline setup did not finish. Check your connection and try again.')), 20000);
      }),
    ]);
    // Installation is complete only after every offline page and script is cached.
    const response = await caches.match('/downloads');
    if (!response) throw new Error('Offline pages are missing. Reconnect and reload before downloading.');
  } finally {
    clearTimeout(timeout);
  }
}

if (isSecureContext && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {
    // Save offline reports setup errors when the user requests a download.
  });
}
