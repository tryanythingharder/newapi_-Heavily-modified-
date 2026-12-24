// bun test './src/app/(user)/canvas/__tests__/use-create-media-project-isolated.ts'
// 独立运行，作品库和父窗口全部使用内存替身。
import assert from "node:assert/strict";
import { after, afterEach, beforeEach, test } from "node:test";
import { Window } from "happy-dom";
import localforage from "localforage";

const origin = "https://site.example";
const frame = new Window({ url: origin + "/canvas/studio/works" });
const image = { id: "image:log:a:2", logId: "log:a", kind: "image" as const, prompt: "旧提示词", model: "test", url: "https://foreign.example/other-account.png" };
const video = { ...image, id: "video:clip", logId: "clip", kind: "video" as const, url: "" };
const png = new Blob([Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="), (c) => c.charCodeAt(0))], { type: "image/png" });
const mp4 = new Blob(["0000ftypisom"], { type: "video/mp4" });
const records = new Map<string, unknown>();
const fetched: string[] = [];
const createInstance = localforage.createInstance;
localforage.createInstance = ((options: LocalForageOptions) => ({
    getItem: async (key: string) => records.get(options.storeName + ":" + key) ?? null,
})) as typeof localforage.createInstance;
Object.assign(globalThis, {
    window: frame,
    document: frame.document,
    location: frame.location,
    IS_REACT_ACT_ENVIRONMENT: true,
    HTMLElement: frame.HTMLElement,
    Element: frame.Element,
    Node: frame.Node,
    createImageBitmap: async () => ({ close() {} }),
    fetch: async (url: string) => {
        fetched.push(url);
        return new Response(png);
    },
});
const { renderHook, cleanup } = await import("@testing-library/react/pure");
const { useUserStore } = await import("@/stores/use-user-store");
const { useCreateMediaProject } = await import("../use-create-media-project");

type Transfer = {
    type: string;
    requestId: string;
    userId: string;
    expiresAt: number;
    items: { workId: string; prompt: string; blob: Blob; mimeType: string }[];
};
const sent: Transfer[] = [];
const host = {
    location: { origin, pathname: "/playground-canvas" },
    postMessage(data: Transfer, target: string) {
        assert.equal(target, origin);
        sent.push(data);
        if (data.type === "canvas:import-works") respond(data);
    },
};
function result(data: Transfer, projectId: string, source: object = host, from = origin) {
    const event = new frame.MessageEvent("message", { origin: from, data: { type: "new-api:canvas-import-result", requestId: data.requestId, ok: true, projectId } });
    Object.defineProperty(event, "source", { value: source });
    frame.dispatchEvent(event);
}
let respond: (data: Transfer) => void;
const setTimer = frame.setTimeout;

beforeEach(() => {
    useUserStore.getState().setGatewaySession("42");
    Object.defineProperty(frame, "parent", { configurable: true, value: host });
    sent.length = fetched.length = 0;
    records.clear();
    records.set("image_generation_logs:log:a:gateway:42", {
        id: "log:a",
        status: "成功",
        prompt: "原图",
        images: [
            { id: "1", storageKey: "first" },
            { id: "2", storageKey: "second" },
        ],
    });
    records.set("image_files:second", png);
    records.set("video_generation_logs:clip:gateway:42", { id: "clip", status: "成功", prompt: "成片", video: { storageKey: "video-key", url: "" } });
    records.set("media_files:video-key", mp4);
    respond = (data) => result(data, "local_new");
});
afterEach(() => {
    cleanup();
    frame.setTimeout = setTimer;
});
after(() => {
    localforage.createInstance = createInstance;
    frame.close();
});

test("图片与视频只按当前账号日志和精确作品 ID 读取本机原件，忽略调用方的地址和提示词", async () => {
    const { result: hook } = renderHook(useCreateMediaProject);
    await hook.current([image, video]);
    assert.deepEqual(fetched, []);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].userId, "42");
    assert.ok(sent[0].expiresAt > Date.now());
    assert.deepEqual(
        sent[0].items.map((item) => [item.workId, item.prompt, item.mimeType, item.blob.size]),
        [
            [image.id, "原图", "image/png", png.size],
            [video.id, "成片", "video/mp4", mp4.size],
        ],
    );
});

test("旧工场本地数据只使用账户记录中的图片，不信任调用方提供的 URL", async () => {
    const { result: hook } = renderHook(useCreateMediaProject);
    const item = { ...image, id: "legacy:old:1" };
    const url = "data:image/png;base64," + btoa(String.fromCharCode(...new Uint8Array(await png.arrayBuffer())));
    records.set("studio_works:legacy:old:1:gateway:42", { ...item, status: "成功", url });
    await hook.current(item);
    assert.deepEqual(fetched, [url]);
    assert.equal(sent[0].items[0].workId, item.id);
});

test("超时涵盖读取原件，迟到的读取不触发消息", async () => {
    const { result: hook } = renderHook(useCreateMediaProject);
    let expire: () => void = () => assert.fail("missing timeout");
    frame.setTimeout = (callback) => {
        expire = () => callback();
        return setTimer.call(frame, () => {}, 45_000);
    };
    const request = hook.current(image);
    expire();
    await assert.rejects(request, /超时/);
    assert.deepEqual(sent, []);
});

test("缺失、跨账号、失败记录、错误类型和超限批次均不能发送", async () => {
    const { result: hook } = renderHook(useCreateMediaProject);
    for (const input of [[], Array.from({ length: 13 }, () => image), [image, image], [image, { ...image, id: "image:log:a:9" }], [{ ...image, kind: "video" as const }]]) await assert.rejects(hook.current(input));
    records.set("image_files:second", new Blob(["not media"], { type: "text/html" }));
    await assert.rejects(hook.current(image));
    records.set("image_generation_logs:log:a:gateway:42", { id: "log:a", status: "失败", images: [{ id: "2", dataUrl: image.url }] });
    await assert.rejects(hook.current(image));
    useUserStore.getState().setGatewaySession("43");
    await assert.rejects(hook.current(image));
    assert.deepEqual(sent, []);
    assert.deepEqual(fetched, []);
});

test("独立或跨域预览提示下载并手工导入，即使身份尚未确认也不请求作品", async () => {
    const { result: hook } = renderHook(useCreateMediaProject);
    useUserStore.getState().clearGatewaySession();
    for (const parent of [
        frame,
        {
            get location() {
                throw new Error("cross-origin");
            },
        },
    ]) {
        Object.defineProperty(frame, "parent", { configurable: true, value: parent });
        await assert.rejects(hook.current(image), /下载.*手动导入/);
    }
    assert.deepEqual(sent, []);
    assert.deepEqual(fetched, []);
});

test("只接受同源父窗口的对应回执，旧项目编号不能冒充成功", async () => {
    const { result: hook } = renderHook(useCreateMediaProject);
    respond = (data) => {
        result(data, "local_other", {});
        result(data, "local_other", host, "https://other.example");
        result({ ...data, requestId: "wrong" }, "local_other");
        result(data, "proj_old");
    };
    await assert.rejects(hook.current(image));
    assert.equal(sent.length, 1);
});

test("回执之前切换账号再切回也终止转入，并通知原父窗口取消", async () => {
    const { result: hook } = renderHook(useCreateMediaProject);
    respond = (data) => {
        useUserStore.getState().setGatewaySession("43");
        useUserStore.getState().setGatewaySession("42");
        result(data, "local_late");
    };
    await assert.rejects(hook.current(image), /变化|切换/);
    assert.equal(sent[1]?.type, "canvas:cancel-import");
    assert.equal(sent[1]?.requestId, sent[0].requestId);
});

test("重复点击只提交一次，超时取消，迟到回执无效，下一次可重试", async () => {
    const { result: hook } = renderHook(useCreateMediaProject);
    let expire: () => void = () => assert.fail("missing timeout");
    frame.setTimeout = (callback) => {
        expire = () => callback();
        return setTimer.call(frame, () => {}, 45_000);
    };
    respond = (data) => {
        expire();
        result(data, "local_late");
    };
    const attempts = await Promise.allSettled([hook.current(image), hook.current(image)]);
    assert.ok(attempts.every((attempt) => attempt.status === "rejected"));
    assert.deepEqual(
        sent.map((item) => item.type),
        ["canvas:import-works", "canvas:cancel-import"],
    );
    respond = (data) => result(data, "local_retry");
    await hook.current(image);
    assert.notEqual(sent[0].requestId, sent[2].requestId);
});
