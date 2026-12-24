import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import axios from "axios";
import { Storage } from "happy-dom";

import { batchCanvasImageTaskStatus, createCanvasImageTask, pollCanvasImageTaskStatus, type CanvasImageTask } from "../image";
import { defaultConfig, useConfigStore } from "@/stores/use-config-store";
import { GATEWAY_SESSION_MARKER, useUserStore } from "@/stores/use-user-store";

const relay = "/canvas/api/gateway/relay/v1";
const model = "gpt-image-2";
const execution = { accountKey: "gateway:101", tokenId: 7, channelId: "gateway:7", model };
const pending = { object: "image.task", task_id: "imgtask_one", status: "pending", model, created_at: 1795066979 };
const url = "https://cdn.example/image.png";
const reference = { id: "ref", name: "input.png", type: "image/png", dataUrl: "data:image/png;base64,YQ==" };
const originalFetch = globalThis.fetch;
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
const originalAdapter = axios.defaults.adapter;
const config = () => useConfigStore.getState().config;
const requests: Array<{ url: string; init: RequestInit }> = [];
let responses: Array<Response | Error>;

beforeEach(() => {
    requests.length = 0;
    responses = [];
    Object.defineProperty(globalThis, "window", { configurable: true, value: { setTimeout, clearTimeout, localStorage: new Storage(), location: { origin: "https://example.test" } } });
    useUserStore.setState({ runtimeMode: "embedded", gatewayUserId: "101", token: GATEWAY_SESSION_MARKER, isReady: true });
    const models = [model, "agnes-image-2.1"].map((id) => ({ id, supportedEndpointTypes: ["image-generation"] }));
    useConfigStore.setState({
        gateway: {
            embedded: true, authenticated: true, locked: true, usable: true, userId: "101", reason: "ok", baseUrl: relay,
            tokens: [7, 8].map((id) => ({ id, name: String(id), group: "vip" })),
        },
        gatewayCatalogs: { 7: { status: "ready", models } },
        config: {
            ...defaultConfig, model, imageModel: model, baseUrl: relay, channelMode: "local", size: "1:1", quality: "low",
            apiKey: "never-persist", imageChannelId: "gateway:7", activeChannelId: "gateway:7",
            localChannels: [{ id: "gateway:7", name: "图片", protocol: "openai", baseUrl: relay, apiKey: "", models: models.map((item) => item.id), gatewayModels: models }],
        },
    });
    axios.defaults.adapter = async (request) => ({ config: request, status: 200, statusText: "OK", headers: {}, data: { code: 0, data: { autoSyncAllAssets: false } } });
    globalThis.fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
        requests.push({ url: String(input), init });
        const response = responses.shift();
        if (!response || response instanceof Error) throw response || new Error("意外请求");
        return response;
    }) as typeof fetch;
});

afterEach(() => {
    globalThis.fetch = originalFetch;
    axios.defaults.adapter = originalAdapter;
    if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
    else Reflect.deleteProperty(globalThis, "window");
    useConfigStore.getState().resetGateway();
});

test("提交一次后，序列化恢复的任务只用原令牌查询，能解析混合图片结果", async () => {
    responses.push(Response.json(pending, { status: 202 }), Response.json({ ...pending, status: "processing" }),
        Response.json({ ...pending, status: "succeeded", response: { data: [{ url }, { b64_json: "YQ==" }] } }));
    const task = await createCanvasImageTask(config(), "海", [], { source: "image-workbench", sourceId: "log", clientTaskId: "client_1" });
    assert.equal(task.id, pending.task_id);
    assert.equal(task.status, "queued");
    assert.deepEqual(task.gatewayExecution, execution);
    const serialized = JSON.stringify(task);
    assert.doesNotMatch(serialized, /never-persist|apiKey|Authorization|gateway-session/);
    const post = requests[0];
    const body = JSON.parse(String(post.init.body));
    assert.equal(post.url, relay + "/images/generations");
    assert.equal(post.init.method, "POST");
    assert.equal(body.async, true);
    assert.equal(body.size, "1024x1024");
    assert.equal(body.prompt, "海");
    assert.equal(body.model, model);
    assert.equal(body.clientTaskId, undefined);
    useConfigStore.setState({ config: { ...config(), activeChannelId: "gateway:8", imageChannelId: "gateway:8" }, gatewayCatalogs: {} });
    const restored = JSON.parse(serialized) as CanvasImageTask;
    const [running] = await batchCanvasImageTaskStatus(config(), [restored, restored]);
    assert.equal(running.status, "processing");
    assert.equal(running.source_id, "log");
    const result = await pollCanvasImageTaskStatus(task.id, undefined, running.gatewayExecution);
    assert.equal(result.status, "completed");
    assert.deepEqual(result.image_urls, [url, reference.dataUrl]);
    assert.equal(requests.length, 3);
    for (const [index, request] of requests.entries()) {
        const headers = new Headers(request.init.headers);
        assert.equal(headers.get("X-Canvas-Token-Id"), "7");
        assert.equal(headers.has("Authorization"), false);
        if (index) {
            assert.equal(request.init.method, "GET");
            assert.equal(request.url, relay + "/images/generations/" + task.id);
            assert.equal(request.init.cache, "no-store");
        }
    }
});

test("账号变化、令牌被移除、快照缺失、本地编号和已中止请求不会发出续查", async () => {
    const id = pending.task_id;
    await assert.rejects(pollCanvasImageTaskStatus(id), /快照/);
    await assert.rejects(pollCanvasImageTaskStatus("client_1", undefined, execution), /编号/);
    await assert.rejects(pollCanvasImageTaskStatus(id, AbortSignal.abort(), execution), { name: "AbortError" });
    await assert.rejects(pollCanvasImageTaskStatus(id, undefined, { ...execution, tokenId: 9, channelId: "gateway:9" }), /令牌/);
    useUserStore.setState({ gatewayUserId: "102" });
    await assert.rejects(pollCanvasImageTaskStatus(id, undefined, execution), /账号/);
    assert.equal(requests.length, 0);
});

test("轮询失败按任务隔离，错误脱敏，短暂故障仅重查 GET", async () => {
    const one = { id: pending.task_id, status: "queued", gatewayExecution: execution };
    const two = { ...one, id: "imgtask_two" };
    responses.push(Response.json({ ...pending, status: "failed", error: { message: JSON.stringify({ error: { message: "上游失败 Bearer private-token" } }) } }),
        new Response(null, { status: 503 }), Response.json({ ...pending, task_id: two.id, status: "succeeded", response: { data: [] } }));
    const [failed, retry] = await batchCanvasImageTaskStatus(config(), [one, two]);
    assert.equal(failed.status, "failed");
    assert.equal(failed.error?.message, "上游失败 ***");
    assert.equal(retry.status, "queued");
    const [invalid] = await batchCanvasImageTaskStatus(config(), [retry]);
    assert.equal(invalid.status, "failed");
    assert.match(invalid.error?.message || "", /有效图片/);
    assert.equal(requests.length, 3);
    assert.ok(requests.every(({ init }) => init.method === "GET"));
});

test("提交即使超时、限流或收到不完整回执也不能自动重发", async () => {
    responses.push(new TypeError("network"), new Response(null, { status: 429 }), new Response(null, { status: 502 }), Response.json({ status: "pending" }, { status: 202 }));
    for (let i = 1; i <= 4; i++) {
        await assert.rejects(createCanvasImageTask(config(), "海", []));
        assert.equal(requests.length, i);
    }
});

test("旧网关直接返回图片、multipart 编辑、流式及 Chat 均兼容同步完成", async () => {
    for (let i = 0; i < 3; i++) responses.push(Response.json({ data: [{ url }] }));
    responses.push(Response.json({ choices: [{ message: { images: [{ image_url: { url } }] } }] }));
    const direct = await createCanvasImageTask(config(), "海", []);
    const edit = await createCanvasImageTask(config(), "编辑", [reference]);
    const stream = await createCanvasImageTask({ ...config(), streamImages: "1" }, "海", []);
    const chat = await createCanvasImageTask({ ...config(), apiMode: "chat" }, "海", []);
    assert.deepEqual([direct, edit, stream, chat].map((task) => task.image_url), [url, url, url, url]);
    assert.equal(requests.length, 4);
    assert.equal(requests[1].url, relay + "/images/edits");
    const form = requests[1].init.body as FormData;
    assert.equal(form.has("async"), false);
    assert.equal(form.getAll("image").length, 1);
    assert.equal(JSON.parse(String(requests[2].init.body)).async, undefined);
    assert.equal(requests[3].url, relay + "/chat/completions");
});

test("JSON 参考图编辑可异步提交，普通编辑的失败不会重发", async () => {
    responses.push(Response.json(pending, { status: 202 }), new Response(null, { status: 503 }));
    await createCanvasImageTask({ ...config(), model: "agnes-image-2.1" }, "编辑", [reference]);
    const body = JSON.parse(String(requests[0].init.body));
    assert.equal(body.async, true);
    assert.deepEqual(body.extra_body.image, [reference.dataUrl]);
    await assert.rejects(createCanvasImageTask(config(), "编辑", [reference]));
    assert.equal(requests.length, 2);
});

test("独立版沿用画布任务协议和鉴权", async () => {
    useUserStore.setState({ runtimeMode: "standalone", gatewayUserId: "", token: "local-session" });
    const task = { id: "standalone", status: "queued" };
    responses.push(Response.json({ code: 0, data: task }), Response.json({ code: 0, data: [task] }));
    const remote = { ...defaultConfig, channelMode: "remote" as const, model };
    const result = await createCanvasImageTask(remote, "海", []);
    assert.deepEqual(await batchCanvasImageTaskStatus(remote, [result.id]), [task]);
    assert.ok(requests[0].url.endsWith("/api/v1/canvas/image-tasks"));
    assert.equal(JSON.parse(String(requests[0].init.body)).request.async, undefined);
    assert.ok(requests[1].url.endsWith("/api/v1/canvas/image-tasks/status"));
    assert.equal(new Headers(requests[1].init.headers).get("Authorization"), "Bearer local-session");
});
