/* Samba Inventory: keeps the app's own files on the device, so it opens without internet (the data has its own
   copy on the device, see sync.js). Each build gets its own cache, filled in one go, so the files of two versions
   never mix; the old cache is removed once the new one is complete. */
const V = 'samba-app-4070a2e9f95b';
const FILES = ["./", "index.html", "loader.js", "config.js", "manifest.webmanifest", "icon.svg", "icon-192.png", "icon-512.png", "apple-touch-icon.png", "vendor/supabase.js", "vendor/xlsx.full.min.js", "vendor/exceljs.min.js", "vendor/html2canvas.min.js", "vendor/jspdf.umd.min.js"];
// Every cache of this service worker holds this entry. One without it is from the service worker live until the review
// of 2026-11-27 (P1-8), whose login screen can no longer log in (it asks public.login_email, which only refuses now).
const GEN = '__samba-sw-2';
// fetched fresh (not from the browser's short-term cache), so a new version never keeps an old file
self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, {cache: 'reload'}))).then(() => c.put(GEN, new Response('2'))))
    .then(() => self.skipWaiting()));
});
// Taking over: the old caches go. Coming after the service worker of before, every window of the app is opened again:
// the page it showed came from that one's copy, the old login screen, which the browser keeps running until the page is
// opened again (only then do pages get this one's files). So the first start after the update, which is what puts this
// one in place, ends on the new login screen instead of the old one, and a page of the program opens as after a reload
// (what waits to be sent is kept on the device). A later update of this one opens nothing again.
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    let older = false;
    for (const k of await caches.keys()) {
      if (!k.startsWith('samba-app-') || k === V) continue;
      try { if (!(await (await caches.open(k)).match(GEN))) older = true; } catch (err) {}
      await caches.delete(k);
    }
    await self.clients.claim();
    if (!older) return;
    // (without its fragment: a «نسيت رقمك السري» link's one-time login is not to be read twice)
    for (const w of await self.clients.matchAll({type: 'window'})) { try { await w.navigate(w.url.split('#')[0]); } catch (err) {} }
  })());
});
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url); if (u.origin !== self.location.origin) return;
  e.respondWith(caches.open(V).then(async c => {
    const hit = await c.match(r, {ignoreSearch: true});
    if (hit) return hit;
    try { return await fetch(r); }
    catch (err) { return (r.mode === 'navigate' && await c.match('index.html')) || Response.error(); }
  }));
});
