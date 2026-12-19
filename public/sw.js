// Tombstone for the retired @ducanh2912/next-pwa service worker.
// Legacy clients update /sw.js; this worker clears caches and unregisters
// itself so the browser can register /serwist/sw.js on the next load.
// Remove this file after ~2 releases once the old worker has drained.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", async (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
      await self.registration.unregister();
    })(),
  );
});
