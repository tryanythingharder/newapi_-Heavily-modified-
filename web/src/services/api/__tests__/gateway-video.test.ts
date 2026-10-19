import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import axios from "axios";

import { createVideoGenerationTask } from "../video";
import { defaultConfig, useConfigStore } from "@/stores/use-config-store";
import { GATEWAY_SESSION_MARKER, useUserStore } from "@/stores/use-user-store";

const RELAY = "/canvas/api/gateway/relay/v1";
const originalAdapter = axios.defaults.adapter;
let submitted: Array<{ url: string; body: Record<string, unknown> }> = [];

beforeEach(() => {
    submitted = [];
    useConfigStore.getState().resetGateway();
    useUserStore.setState({ runtimeMode: "embedded", gatewayUserId: "101", token: GATEWAY_SESSION_MARKER, isReady: true, identityRevision: 1 });
    const models = [
        "minimax-h3-768p", "minimax_h3", "grok-imagine-video", "veo-3.1", "wan3.0-video", "seedance-2.0官方版",
    ].map((id) => ({ id, supportedEndpointTypes: [] }));
    useConfigStore.setState({
        gateway: {
            embedded: true, locked: true, authenticated: true, usable: true, reason: "ok", userId: "101", tokenId: 7,
            baseUrl: RELAY, tokens: [{ id: 7, name: "视频", group: "vip" }],
        },
        gatewayCatalogs: { 7: { status: "ready", models } },
        config: {
            ...defaultConfig, channelMode: "local", baseUrl: RELAY,
            model: "seedance-2.0官方版", videoModel: "seedance-2.0官方版",
            videoChannelId: "gateway:7", activeChannelId: "gateway:7",
            videoSeconds: "10", vquality: "480", size: "16:9", videoGenerateAudio: "true",
            localChannels: [{ id: "gateway:7", protocol: "openai", name: "视频 · vip", baseUrl: RELAY, apiKey: "", models: models.map((model) => model.id), gatewayModels: models }],
        },
    });
    axios.defaults.adapter = async (request) => {
        const data = typeof request.data === "string" ? JSON.parse(request.data) : request.data;
        submitted.push({ url: request.url || "", body: data as Record<string, unknown> });
        return { data: { id: "task_1", object: "video", model: request.url, status: "queued", progress: 0 }, status: 200, statusText: "OK", headers: {}, config: request, request };
    };
});

afterEach(() => {
    axios.defaults.adapter = originalAdapter;
    useConfigStore.getState().resetGateway();
});

function withModel(model: string) {
    const state = useConfigStore.getState();
    return { ...state.config, model, videoModel: model };
}

const publicImage = { id: "img-1", name: "one.png", type: "image/png", url: "https://cdn.example/one.png", dataUrl: "" };
const publicVideo = { id: "vid-1", name: "one.mp4", type: "video/mp4", url: "https://cdn.example/one.mp4" };
const referenceImages = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `img-${index + 1}`, name: `${index + 1}.png`, type: "image/png", url: `https://cdn.example/${index + 1}.png`, dataUrl: "" }));

function meta(entry: { body: Record<string, unknown> }): Record<string, unknown> {
    return (entry.body.metadata as Record<string, unknown> | undefined) ?? {};
}

test("内置模式视频提交走站内中转并按 88api 标准构造请求体", async () => {
    await createVideoGenerationTask(withModel("minimax-h3-768p"), "夜海交锋", { references: [publicImage] });
    assert.equal(submitted.length, 1);
    assert.equal(submitted[0].url, `${RELAY}/videos`);
    // MiniMax 系的普通参考图必须放 metadata.referenceImages，顶层 images 会被当首尾帧。
    assert.deepEqual(meta(submitted[0]).referenceImages, ["https://cdn.example/one.png"]);
    assert.equal(submitted[0].body.images, undefined);
    assert.equal(submitted[0].body.model, "minimax-h3-768p");
    assert.equal(submitted[0].body.seconds, "10");
    assert.equal(submitted[0].body.resolution, "480p");
    assert.equal(submitted[0].body.ratio, "16:9");
});

test("Minimax 多张参考图不会落到会被当作首尾帧的顶层 images", async () => {
    const references = referenceImages(3);
    await createVideoGenerationTask(withModel("minimax_h3"), "分镜", { references });
    assert.deepEqual((meta(submitted[0]).referenceImages as string[] | undefined)?.length, 3);
    assert.equal(submitted[0].body.images, undefined);
});

test("非 MiniMax 模型的参考图走顶层 images，Veo 的参考视频走顶层 videos", async () => {
    await createVideoGenerationTask(withModel("grok-imagine-video"), "机甲", { references: [publicImage] });
    assert.deepEqual(submitted[0].body.images, ["https://cdn.example/one.png"]);
    assert.equal(meta(submitted[0]).referenceImages, undefined);

    await createVideoGenerationTask(withModel("veo-3.1"), "海战", { videoReferences: [publicVideo] });
    assert.deepEqual(submitted[1].body.videos, ["https://cdn.example/one.mp4"]);
    assert.equal(meta(submitted[1]).referenceVideos, undefined);
    // Veo 的否定提示词与音频开关按文档放 metadata。
    assert.equal(submitted[1].body.negative_prompt, undefined);
    assert.equal(meta(submitted[1]).generateAudio, true);
});

test("首尾帧与普通参考视频分别落在文档字段上", async () => {
    await createVideoGenerationTask(withModel("wan3.0-video"), "分镜", {
        firstFrame: publicImage,
        videoReferences: [publicVideo],
    });
    assert.deepEqual(meta(submitted[0]).firstFrame, "https://cdn.example/one.png");
    assert.deepEqual(meta(submitted[0]).lastFrame, undefined);
    assert.deepEqual(meta(submitted[0]).referenceVideos, ["https://cdn.example/one.mp4"]);
});

test("无参考的文生视频不带任何媒体字段", async () => {
    await createVideoGenerationTask(withModel("seedance-2.0官方版"), "太平洋夜战");
    assert.equal(submitted[0].body.images, undefined);
    assert.equal(submitted[0].body.metadata, undefined);
    assert.equal(submitted[0].body.model, "seedance-2.0官方版");
    assert.equal(submitted[0].body.resolution, "480p");
});

test("画布代理地址不会被当成公网参考图，改为签名公开链接", async () => {
    const originalFetch = globalThis.fetch;
    const signed = "https://signed.example/abc";
    globalThis.fetch = (async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/files") && url.includes("/public-url")) {
            return new Response(JSON.stringify({ code: 0, data: { url: signed } }), { status: 200, headers: { "content-type": "application/json" } });
        }
        if (url.includes("/api/v1/files")) {
            return new Response(JSON.stringify({ code: 0, data: { id: "new-file" } }), { status: 200, headers: { "content-type": "application/json" } });
        }
        throw new Error(`unexpected fetch: ${url}`);
    }) as typeof fetch;
    try {
        await createVideoGenerationTask(withModel("seedance-2.0官方版"), "换背景", {
            references: [{
                id: "img-proxy",
                name: "proxy.png",
                type: "image/png",
                url: "/canvas/api/files/a49bee0d-7609-497a-ad71-16363c00c6d0/content",
                dataUrl: "",
                storageKey: "server:a49bee0d-7609-497a-ad71-16363c00c6d0",
            }],
        });
        const submit = submitted.find((entry) => entry.url.endsWith("/videos"));
        assert.deepEqual(submit?.body.images, [signed]);
    } finally {
        globalThis.fetch = originalFetch;
    }
});
