/* Keeps the app usable without a connection.
   Pages and data: newest version first, the stored one when there is no connection.
   Voice clips: the stored one first, because they are many and never change. Raise VOICE when clips were made again. */
const SHELL = 'gymcoach-shell-10', VOICE = 'gymcoach-voice-1';
const FILES = ['./', 'index.html', 'css/app.css', 'manifest.webmanifest', 'icon-180.png', 'js/app.js', 'js/player.js', 'js/audio.js', 'js/session.js', 'js/plan.js', 'js/figure.js', 'js/store.js', 'js/config.js',
  'data/exercises.json', 'data/lines.json', 'data/clips.json', 'data/voice.json'];

self.addEventListener('install', e => e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('gymcoach-') && n !== SHELL && n !== VOICE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  // Records go straight to the sheet and are never stored here
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (!url.pathname.startsWith(new URL(self.registration.scope).pathname)) return;
  if (url.pathname.includes('/voice/')) {
    e.respondWith(caches.open(VOICE).then(async c => {
      const hit = await c.match(e.request); if (hit) return hit;
      const r = await fetch(e.request); if (r.status === 200) c.put(e.request, r.clone()); return r;
    }));
    return;
  }
  e.respondWith((async () => {
    const c = await caches.open(SHELL);
    try {
      // A gym with one bar of signal must not hold up the start
      const r = await Promise.race([fetch(e.request), new Promise((_, no) => setTimeout(no, 4000))]);
      if (r.ok) c.put(e.request, r.clone());
      return r;
    } catch (x) { return (await c.match(e.request, { ignoreSearch: true })) || fetch(e.request); }
  })());
});

