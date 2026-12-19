/**
 * Retired service worker.
 *
 * It used to cache the photo backgrounds. The Grove design draws its landscape
 * in SVG, so there is nothing left to cache. Browsers that still have the old
 * worker installed fetch this file on their next update check: it deletes the
 * old cache and unregisters itself. The app no longer registers a worker.
 * This file can be deleted once old installs have had time to update.
 */

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
      await self.registration.unregister();
    })(),
  );
});
