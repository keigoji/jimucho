// 寺務帳 オフライン用キャッシュ。ファイルを更新したら VERSION を上げる
const VERSION = 'jimucho-v1.5.0';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'config.js', 'firebase.js', 'xlsx.full.min.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // ネット優先（最新を取得）。つながらない・電波が弱くて3秒以内に返らないときはキャッシュ
  const cached = () => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'));
  const net = fetch(e.request).then(r => { if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); } return r; });
  e.respondWith(new Promise(resolve => {
    let done = false; const fin = r => { if (!done && r) { done = true; resolve(r); } };
    const t = setTimeout(() => cached().then(r => r ? fin(r) : net.then(fin, () => fin(Response.error()))), 3000);
    net.then(r => { clearTimeout(t); fin(r); }, () => { clearTimeout(t); cached().then(r => fin(r || Response.error())); });
  }));
});
