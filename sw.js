// 通信がなくても開けるようにするための仕組み
const CACHE = 'app-629108-50a9f07bd7-14d8fadc';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-180.png?v=14d8fadc', './icon-192.png?v=14d8fadc', './icon-512.png?v=14d8fadc'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // ページ本体：通信できれば最新を取り、できなければ保存した分を出す
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req.url, { cache: 'no-cache' }).then(res => { const copy = res.clone(); caches.open(CACHE).then(c => c.put('./index.html', copy)); return res; }).catch(() => caches.match('./index.html')));
    return;
  }
  // 文字のデータとアイコン：保存した分を先に使う
  if (url.origin === location.origin || url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); return res;
    }).catch(() => Response.error())));
  }
});

// ---- ここから push-sw.js ----
// 「勉強していない日」の通知を受け取って出す（build_pwa.py の --sw-extra で sw.js の最後に足す）
// サーバーからは中身なしの通知が届く。連続日数は、アプリが IndexedDB に書いた値から読む。

function pwGetState() {
  return new Promise(resolve => {
    try {
      const r = indexedDB.open('takken-5min', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => {
        const db = r.result;
        try {
          const q = db.transaction('kv').objectStore('kv').get('st');
          q.onsuccess = () => { db.close(); resolve(q.result && typeof q.result === 'object' ? q.result : null); };
          q.onerror = () => { db.close(); resolve(null); };
        } catch (e) { db.close(); resolve(null); }
      };
      r.onerror = () => resolve(null);
    } catch (e) { resolve(null); }
  });
}

function pwYmd(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

self.addEventListener('push', e => {
  e.waitUntil((async () => {
    const st = await pwGetState();
    const now = new Date();
    const today = pwYmd(now);
    const y = new Date(now); y.setDate(y.getDate() - 1);
    const streak = st && Number.isInteger(st.streak) ? st.streak : 0;
    let body = '今日の5分がまだです。○×を5問だけ解いてみませんか？';
    if (st && st.last === today) body = '今日の分はもう解きました。明日も5分だけ続けましょう。';
    else if (st && st.last === pwYmd(y) && streak >= 2) body = `連続${streak}日の記録が今日で止まりそうです。5問だけ解いてつなげましょう。`;
    // iPhone は、届いた通知を必ず画面に出さないと通知を止めてしまう。どの場合も出す
    await self.registration.showNotification('毎日5分宅建', {
      body, icon: 'icon-192.png?v=14d8fadc', tag: 'daily', data: { url: self.registration.scope },
    });
  })());
});

// 通知を押したら、アプリを開く（開いていればそれを前に出す）
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of list) {
      if ('focus' in c) { try { await c.focus(); return; } catch (x) {} }
    }
    if (self.clients.openWindow) await self.clients.openWindow(self.registration.scope);
  })());
});
