/** The worker is emitted only by the Pages build, beside its HTML entry point. */
export async function watchPagesWorker(onUpdate: (reload: (() => void) | null) => void) {
  if (!window.isSecureContext || !('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
  const workers = navigator.serviceWorker;
  const scriptURL = new URL('./sw.js', location.href).href;
  const controlled = () => workers.controller?.scriptURL === scriptURL;
  let wasControlled = controlled();
  try {
    const registration = await workers.register('./sw.js');
    const notify = () => {
      const next = registration.waiting;
      if (!next || !workers.controller) return;
      onUpdate(() => {
        next.postMessage('activate-update');
      });
    };
    const watchInstalling = () => {
      const installing = registration.installing;
      installing?.addEventListener('statechange', notify);
    };
    registration.addEventListener('updatefound', watchInstalling);
    watchInstalling();
    workers.addEventListener('controllerchange', () => {
      onUpdate(null);
      // An update accepted in another tab also retires this tab's hashed chunks.
      if (wasControlled && controlled()) location.reload();
      wasControlled = controlled();
    });
    notify();
    // An installed app can stay open for days. Check again when it returns to the foreground.
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) void registration.update().catch(() => {});
    });
  } catch {
    // Play remains available when the browser or network blocks worker registration.
  }
}
