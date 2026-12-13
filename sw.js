/* Points service worker: takes a photo shared from any app, holds it, and
   hands the app back a normal page. No network, no upload. */
const DB = "points-share", STORE = "p";
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function put(key, val) {
  const d = await idb();
  return new Promise((res, rej) => {
    const t = d.transaction(STORE, "readwrite");
    t.objectStore(STORE).put(val, key);
    t.oncomplete = res; t.onerror = () => rej(t.error);
  });
}

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "POST" || !url.pathname.endsWith("/share-target")) return;
  event.respondWith((async () => {
    try {
      const form = await event.request.formData();
      const file = form.get("photo");
      const text = (form.get("text") || "") + " " + (form.get("url") || "");
      if (file && file.size) await put("pending", { blob: file, name: file.name, type: file.type, text: text.trim(), at: Date.now() });
      else if (text.trim()) await put("pending", { text: text.trim(), at: Date.now() });
    } catch (e) { /* fall through to the app either way */ }
    return Response.redirect("./?shared=1", 303);
  })());
});
