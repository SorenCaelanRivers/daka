// 缓存策略：先用缓存立刻显示，再在后台更新（stale-while-revalidate）。
// 这样第二次以后进页面都是瞬开，网络只在后台干活。
const CACHE = 'daka-v14';

// 首屏必须有的东西，装的时候就下好
const CORE = [
  './', './index.html', './manifest.json',
  './icon-32.png', './icon-180.png', './icon-192.png', './icon-512.png', './icon-maskable-512.png',
  './img/happy.webp', './img/stand.webp',
  './img/home_morning.jpg', './img/home_dusk.jpg', './img/home_night.jpg',
  './img/bg_sisters.webp', './img/bg_gown.webp', './img/bg_lace.webp', './img/bg_gigantic.webp', './img/bg_coldlight.webp',
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => Promise.all(CORE.map(u => c.add(u).catch(() => {}))))   // 单个失败不影响整体
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;   // 别人的东西不碰

  const isPage = req.mode === 'navigate' || url.pathname.endsWith('/')
               || url.pathname.endsWith('/index.html');

  e.respondWith((async () => {
    const cache = await caches.open(CACHE);

    // 页面：先联网，拿不到才用缓存。这样改了版，刷一下就是新的
    if (isPage) {
      try {
        const fresh = await fetch(req);
        if (fresh && fresh.status === 200) cache.put(req, fresh.clone()).catch(() => {});
        return fresh;
      } catch {
        const hit = await cache.match(req, { ignoreSearch: true });
        return hit || (await cache.match('./index.html')) || Response.error();
      }
    }

    const hit = await cache.match(req, { ignoreSearch: true });

    // 命中缓存：立刻返回，同时后台悄悄拉新的
    if (hit) {
      const refresh = fetch(req).then(res => {
        if (res && res.status === 200) cache.put(req, res.clone()).catch(() => {});
        return res;
      }).catch(() => null);
      e.waitUntil(refresh);
      return hit;
    }

    // 没命中：走网络，成功就存一份
    try {
      const res = await fetch(req);
      if (res && res.status === 200) cache.put(req, res.clone()).catch(() => {});
      return res;
    } catch {
      // 断网兜底：页面回落首页
      return (await cache.match('./index.html')) || Response.error();
    }
  })());
});
