const configs = new Map();
const waiters = new Map();

// 子路径部署时 sw 的 scope 形如 /canvas/，由它推导 media 前缀，避免把子路径
// 硬编码进来；根路径部署时 scope 为 /，前缀即 /webdav-media/。
const scopePath = new URL(self.registration.scope).pathname.replace(/\/$/, "");
const MEDIA_PREFIX = `${scopePath}/webdav-media/`;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("message", (event) => {
    if (event.data?.type !== "webdav-media-config") return;
    const id = String(event.data.id || "");
    configs.set(id, event.data.config);
    waiters.get(id)?.resolve(event.data.config);
});
self.addEventListener("fetch", (event) => {
    const url = new URL(event.request.url);
    if (!url.pathname.startsWith(MEDIA_PREFIX)) return;
    event.respondWith(streamWebDAVMedia(event, url));
});

async function streamWebDAVMedia(event, url) {
    const parts = url.pathname.slice(MEDIA_PREFIX.length).split("/");
    const id = decodeURIComponent(parts.shift() || "");
    const objectKey = decodeURIComponent(parts.join("/"));
    const config = configs.get(id) || await requestConfig(event.clientId, id);
    if (!config || !objectKey) return new Response("WebDAV 配置不可用", { status: 503 });
    const headers = new Headers({ Authorization: config.authorization });
    const range = event.request.headers.get("Range");
    if (range) headers.set("Range", range);
    try {
        return await fetch(config.endpoint.replace(/\/+$/, "") + "/" + objectKey.split("/").map(encodeURIComponent).join("/"), {
            method: event.request.method,
            headers,
        });
    } catch {
        return new Response("WebDAV 连接失败", { status: 502 });
    }
}

async function requestConfig(clientId, id) {
    if (waiters.has(id)) return waiters.get(id).promise;
    const client = await self.clients.get(clientId);
    if (!client) return null;
    let resolveConfig;
    const promise = new Promise((resolve) => {
        const timeout = setTimeout(() => {
            waiters.delete(id);
            resolve(null);
        }, 3000);
        resolveConfig = (value) => {
            clearTimeout(timeout);
            waiters.delete(id);
            resolve(value);
        };
    });
    waiters.set(id, { promise, resolve: resolveConfig });
    client.postMessage({ type: "webdav-media-config-request", id });
    return promise;
}
