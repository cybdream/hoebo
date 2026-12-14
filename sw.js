// [KO] 대순회보 뷰어 서비스 워커입니다. 앱을 설치형 웹앱으로 쓸 수 있게 하고, 한 번 본 화면과 기사를 오프라인에서도 열 수 있게 합니다.
//      - 앱 화면(HTML/JS/CSS/아이콘): 네트워크 우선. 배포 직후에도 항상 새 코드를 받고, 오프라인일 때만 저장본을 씁니다.
//      - 데이터(data/*.json): 네트워크 우선. 매일 갱신되는 데이터를 오래된 저장본으로 보여주지 않습니다.
//        오프라인이면 주소의 ?v= 와 상관없이 마지막으로 받은 파일을 씁니다.
//      - 외부 이미지·웹폰트: 손대지 않고 브라우저 기본 동작을 따릅니다.
//      앱 화면 파일 목록이 바뀌면 CACHE_VERSION을 올려 주세요.
// [EN] Service worker: makes the viewer installable and lets pages/articles already seen open offline.
//      App shell and data are both network-first so deploys and the daily data update are never hidden behind a stale cache.
//      Cross-origin requests (images, web fonts) are not intercepted. Bump CACHE_VERSION when the shell file list changes.
const CACHE_VERSION = "v2";
const SHELL_CACHE = `hoebo-shell-${CACHE_VERSION}`;
const DATA_CACHE = `hoebo-data-${CACHE_VERSION}`;
const DATA_CACHE_LIMIT = 80;

const SHELL_FILES = [
  "./",
  "index.html",
  "app.js",
  "js/data-controller.js",
  "js/view-controller.js",
  "js/pwa.js",
  "styles.css",
  "manifest.webmanifest",
  "assets/daesoon-logo-transparent.png",
  "assets/favicon-32.png",
  "assets/favicon-48.png",
  "assets/favicon-96.png",
  "assets/icon-192.png",
  "assets/icon-512.png",
  "assets/apple-touch-icon.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_FILES.map((file) => new Request(file, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key.startsWith("hoebo-") && key !== SHELL_CACHE && key !== DATA_CACHE)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

// [KO] 데이터 저장본이 너무 커지지 않도록 오래된 것부터 지웁니다. (호 파일 하나가 수백 KB)
// [EN] Keep the data cache bounded; oldest entries go first.
async function trimCache(cacheName, limit) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (const request of keys.slice(0, Math.max(0, keys.length - limit))) {
    await cache.delete(request);
  }
}

// [KO] 같은 파일의 예전 버전(?v=…)을 지우고 새 응답을 저장합니다.
// [EN] Store the fresh response, dropping older ?v= variants of the same file.
async function putLatest(cacheName, request, response) {
  const cache = await caches.open(cacheName);
  const old = await cache.keys(request, { ignoreSearch: true });
  await Promise.all(old.map((key) => cache.delete(key)));
  await cache.put(request, response);
}

async function networkFirst(event, cacheName, { fallbackUrl } = {}) {
  const { request } = event;
  try {
    const response = await fetch(request);
    if (response.ok && response.type === "basic") {
      const copy = response.clone();
      event.waitUntil(
        putLatest(cacheName, request, copy)
          .then(() => (cacheName === DATA_CACHE ? trimCache(DATA_CACHE, DATA_CACHE_LIMIT) : undefined))
          .catch(() => {})
      );
    }
    return response;
  } catch (error) {
    const cached = (await caches.match(request, { ignoreSearch: true }))
      || (fallbackUrl && (await caches.match(fallbackUrl)));
    if (cached) return cached;
    throw error;
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const scopePath = new URL(self.registration.scope).pathname;
  const relativePath = url.pathname.startsWith(scopePath) ? url.pathname.slice(scopePath.length) : url.pathname;

  if (request.mode === "navigate") {
    event.respondWith(networkFirst(event, SHELL_CACHE, { fallbackUrl: new URL("index.html", self.registration.scope).href }));
    return;
  }

  if (relativePath.startsWith("data/")) {
    event.respondWith(networkFirst(event, DATA_CACHE));
    return;
  }

  event.respondWith(networkFirst(event, SHELL_CACHE));
});
