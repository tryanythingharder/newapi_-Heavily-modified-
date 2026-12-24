// 独立进程运行：bun test ./src/hooks/__tests__/studio-download-isolated.tsx
// 仅使用内存历史和模拟下载，不接触用户的账号、IndexedDB 或网络。
import assert from "node:assert/strict";
import { test } from "node:test";
import { Window } from "happy-dom";
import localforage from "localforage";
import { unzipSync } from "fflate";
import type { LibraryItem } from "@/app/(user)/studio/works-library";

const window = new Window({ url: "https://studio.example/studio/works" });
const records = new Map<string, unknown>();
const reads: string[] = [];
const requests: string[] = [];
const png = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="), c => c.charCodeAt(0));
const original = new Blob([png], { type: "image/jpeg" });
const dataUrl = "data:image/png;base64," + btoa(String.fromCharCode(...png));
const damaged = original.slice(0, 12);
let closed = 0;
const owner = "gateway:1";
const first: LibraryItem = { kind: "image", id: "image:l:3:t:1", logId: "l:3", storageKey: "key1", url: "blob:expired", status: "成功", model: "m", prompt: "../同名:*?图.png", createdAt: 1 };
const second = { ...first, id: "image:l:3:t:2", storageKey: "key2" };
const missing = { ...first, id: "image:l:3:t:9" };
const server = { ...first, id: "image:l:3:t:3", storageKey: "server:object" };
records.set("image_generation_logs:l:3:gateway:1", { id: "l:3", prompt: first.prompt, status: "成功", images: [
    { id: "t:1", storageKey: "key1", dataUrl: "blob:expired" },
    { id: "t:2", storageKey: "key2", dataUrl: "" },
    { id: "t:3", storageKey: "server:object", dataUrl: "//cdn.example/expired.png" },
] });
records.set("image_files:key1", original);
records.set("image_files:key2", damaged);
records.set("image_files:server:object", damaged);
localforage.createInstance = ((options: LocalForageOptions) => ({
    getItem: async (key: string) => {
        reads.push(key);
        return records.get(options.storeName + ":" + key) ?? null;
    },
})) as typeof localforage.createInstance;
Object.assign(globalThis, {
    window, document: window.document, location: window.location, IS_REACT_ACT_ENVIRONMENT: true,
    HTMLElement: window.HTMLElement, Element: window.Element, Node: window.Node,
    createImageBitmap: async (blob: Blob) => {
        if (blob.size <= 12) throw new Error("decode failed");
        return { close: () => { closed++; } };
    },
    fetch: async (url: string) => {
        if (url === dataUrl) return new Response(original);
        requests.push(url);
        return url.endsWith("/api/files/object/content") ? new Response(original) : new Response("no", { status: 403 });
    },
});
Object.defineProperty(globalThis, "navigator", { value: window.navigator, configurable: true });
const active = () => true;
const signal = new AbortController().signal;
const progress = () => {};

test("只读本账号指定子图，优先本地原图，并拒绝伪图片与损坏的图片", async () => {
    const { prepareStudioDownload, verifiedImage } = await import("@/lib/studio-download");
    for (const blob of [new Blob(), new Blob(["<html>login"], { type: "image/png" }), damaged]) await assert.rejects(verifiedImage(blob));
    const before = closed;
    const result = await prepareStudioDownload([first], owner, active, signal, progress);
    assert.equal(closed, before + 1);
    assert.equal(result?.result?.type, "image/png");
    assert.equal(result?.result?.name, "作品-同名 图.png");
    assert.deepEqual(new Uint8Array(await result!.result!.arrayBuffer()), png);
    assert.equal((await prepareStudioDownload([first], "gateway:11", active, signal, progress))?.result, null);
    assert.equal((await prepareStudioDownload([missing], owner, active, signal, progress))?.result, null);
    assert.equal(requests.length, 0);
});

test("选中项缺少预览仍按原序打包，长款名保留镜头和版本号", async () => {
    const { prepareStudioDownload } = await import("@/lib/studio-download");
    const item = { ...first, prompt: "宽松长款".repeat(7) + " × " + "春季模特".repeat(7) + " · 全身试穿 · v12" };
    const data = await prepareStudioDownload([{ kind:"image", id:"image:missing:1", prompt:"缺图" }, item], owner, active, signal, progress);
    assert.equal(data?.failed, 1);
    const names = Object.keys(unzipSync(new Uint8Array(await data!.result!.arrayBuffer())));
    assert.match(names[0], /^02-作品-宽松.*春季模特 · 全身试穿 · v12\.png$/);
});

test("旧工场导入原图按账号和作品精确读取，不使用调用方替换的地址", async () => {
    const { prepareStudioDownload } = await import("@/lib/studio-download");
    const item = { ...first, id: "legacy:t:i", storageKey: undefined, url: "https://other.example/ignored" };
    records.set("studio_works:legacy:t:i:gateway:1", { ...item, url: dataUrl });
    assert.equal((await prepareStudioDownload([item], owner, active, signal, progress))?.result?.type, "image/png");
    assert.equal((await prepareStudioDownload([item], "gateway:11", active, signal, progress))?.result, null);
    assert.equal(requests.length, 0);
});

test("过期地址走安全代理，再按同一个服务端对象读取", async () => {
    const { prepareStudioDownload } = await import("@/lib/studio-download");
    const result = await prepareStudioDownload([server], owner, active, signal, progress);
    assert.equal(result?.failed, 0);
    assert.match(requests[0], /\/api\/proxy-image\?url=https%3A%2F%2Fcdn.example%2Fexpired.png$/);
    assert.ok(requests.every((url) => !url.startsWith("https://cdn.example")));
    assert.match(requests.at(-1)!, /\/api\/files\/object\/content$/);
});

test("部分成功仍为 ZIP，重试只读取失败项且保留原次序与不同文件名", async () => {
    const { prepareStudioDownload } = await import("@/lib/studio-download");
    const partial = await prepareStudioDownload([first, second], owner, active, signal, progress);
    assert.equal(partial?.failed, 1);
    assert.equal(partial?.result?.type, "application/zip");
    assert.deepEqual(Object.keys(unzipSync(new Uint8Array(await partial!.result!.arrayBuffer()))), ["01-作品-同名 图.png"]);
    reads.length = 0;
    records.set("image_files:key2", original);
    const retried = await prepareStudioDownload([first, second], owner, active, signal, progress, partial!.entries);
    assert.equal(retried?.failed, 0);
    assert.deepEqual(reads, ["l:3:gateway:1", "key2"]);
    const files = unzipSync(new Uint8Array(await retried!.result!.arrayBuffer()));
    assert.deepEqual(Object.keys(files), ["01-作品-同名 图.png", "02-作品-同名 图.png"]);
    assert.deepEqual(files["02-作品-同名 图.png"], png);
    const cancelled = new AbortController();
    assert.equal(await prepareStudioDownload([first, second], owner, active, cancelled.signal, () => cancelled.abort()), null);
});

test("异步结果可再次点击保存，换号后移除入口并释放 URL", async () => {
    const { render, act } = await import("@testing-library/react/pure");
    const { useStudioDownload } = await import("@/hooks/use-studio-download");
    const { useUserStore } = await import("@/stores/use-user-store");
    useUserStore.getState().setGatewaySession("1");
    let hook!: ReturnType<typeof useStudioDownload>;
    function Probe() {
        hook = useStudioDownload(active);
        return <>{hook.dialog}</>;
    }
    const revoked: string[] = [];
    const revoke = URL.revokeObjectURL;
    URL.revokeObjectURL = (url) => { revoked.push(url); revoke(url); };
    const view = render(<Probe />);
    try {
        await act(async () => { hook.download([first]); });
        const link = view.getByText("保存文件");
        const url = link.getAttribute("href")!;
        assert.equal(link.getAttribute("download"), "作品-同名 图.png");
        let saveAttempt = false;
        link.addEventListener("click", (event) => { saveAttempt = !event.defaultPrevented; event.preventDefault(); });
        link.click();
        assert.ok(saveAttempt);
        await act(async () => { useUserStore.getState().setGatewaySession("11"); });
        assert.equal(view.queryByText("保存文件"), null);
        assert.ok(revoked.includes(url));
    } finally { view.unmount(); URL.revokeObjectURL = revoke; window.close(); }
});
