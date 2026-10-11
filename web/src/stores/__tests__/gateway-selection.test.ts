import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import axios from "axios";

import { captureGatewayExecution, channelIdForActiveModel, defaultConfig, gatewayRelayHeaders, restoreGatewayExecution, selectableChannelModels, useConfigStore } from "../use-config-store";
import { GATEWAY_SESSION_MARKER, useUserStore } from "../use-user-store";

const originalAdapter = axios.defaults.adapter;
const gateway = {
    embedded: true, locked: true, authenticated: true, usable: true,
    reason: "ok", userId: "101", tokenId: 7,
    tokens: [{ id: 7, name: "图片", group: "images" }, { id: 8, name: "视频", group: "video" }],
    baseUrl: "/canvas/api/gateway/relay/v1",
};

beforeEach(() => {
    useConfigStore.getState().resetGateway();
    useUserStore.setState({
        runtimeMode: "embedded", identityRevision: 1,
        gatewayUserId: "101", token: GATEWAY_SESSION_MARKER, isReady: true,
    });
    useConfigStore.setState({
        gateway,
        gatewayCatalogs: {
            7: { status: "ready", models: [{ id: "gpt-image-2", supportedEndpointTypes: ["image-generation"] }] },
            8: { status: "ready", models: [{ id: "gpt-image-2", supportedEndpointTypes: ["image-generation"] }, { id: "video-model", supportedEndpointTypes: ["openai-video"] }] },
        },
        config: {
            ...defaultConfig, model: "gpt-image-2", imageModel: "gpt-image-2", videoModel: "video-model",
            imageChannelId: "gateway:7", videoChannelId: "gateway:8", textChannelId: "gateway:7", audioChannelId: "gateway:7", activeChannelId: "gateway:7",
            localChannels: [
                { id: "gateway:7", name: "图片", protocol: "openai", baseUrl: gateway.baseUrl, apiKey: "", models: ["gpt-image-2"] },
                { id: "gateway:8", name: "视频", protocol: "openai", baseUrl: gateway.baseUrl, apiKey: "", models: ["gpt-image-2", "video-model"] },
            ],
        },
    });
});

afterEach(() => {
    axios.defaults.adapter = originalAdapter;
    useConfigStore.getState().resetGateway();
});

test("内置模式不会把当前令牌目录之外的模型标记为可生成", () => {
    const state = useConfigStore.getState();
    assert.equal(state.isAiConfigReady(state.config, "unavailable-image-model"), false);
    assert.equal(state.isAiConfigReady(state.config, "gpt-image-2"), true);
});

test("显式节点令牌失效时保留选择而不是静默换到默认令牌", () => {
    const config = { ...useConfigStore.getState().config, activeChannelId: "gateway:99" };
    assert.equal(channelIdForActiveModel(config), "gateway:99");
    assert.throws(() => captureGatewayExecution(config), /请选择/);
});

test("同名模型的不同节点携带各自令牌而非全局默认", () => {
    const config = useConfigStore.getState().config;
    assert.equal(gatewayRelayHeaders(config)["X-Canvas-Token-Id"], "7");
    assert.equal(gatewayRelayHeaders({ ...config, activeChannelId: "gateway:8" })["X-Canvas-Token-Id"], "8");
    assert.equal(gatewayRelayHeaders(config).Authorization, undefined);
});

test("已确认任务沿原令牌恢复，目录移除模型不妨碍查询但阻止新提交", () => {
    const captured = captureGatewayExecution(useConfigStore.getState().config);
    useConfigStore.setState({ gatewayCatalogs: { 7: { status: "ready", models: [] } } });
    const restored = restoreGatewayExecution({ ...defaultConfig, activeChannelId: "gateway:8" }, captured.gatewayExecution!);
    assert.equal(gatewayRelayHeaders(restored)["X-Canvas-Token-Id"], "7");
    assert.throws(() => captureGatewayExecution(captured), /请选择/);
});

test("换账号或原令牌失效会拒绝已有任务快照", () => {
    const captured = captureGatewayExecution(useConfigStore.getState().config);
    useConfigStore.setState({ gateway: { ...gateway, tokens: gateway.tokens.filter((token) => token.id !== 7) } });
    assert.throws(() => restoreGatewayExecution(captured, captured.gatewayExecution!), /令牌已不可用/);
    useConfigStore.setState({ gateway });
    useUserStore.setState({ gatewayUserId: "202", identityRevision: 2 });
    assert.throws(() => restoreGatewayExecution(captured, captured.gatewayExecution!), /账号已切换/);
});

test("修改能力默认令牌不覆盖其他能力", async () => {
    const before = useConfigStore.getState().config;
    await useConfigStore.getState().selectGatewayToken("image", 8);
    const after = useConfigStore.getState().config;
    assert.equal(after.imageChannelId, "gateway:8");
    assert.equal(after.videoChannelId, before.videoChannelId);
    assert.equal(after.videoModel, before.videoModel);
    assert.equal(after.textChannelId, before.textChannelId);
});

test("空模型响应清除旧目录，并把该能力默认到确实有模型的令牌", async () => {
    axios.defaults.adapter = async (config) => ({ data: { data: [] }, status: 200, statusText: "OK", headers: {}, config });
    await useConfigStore.getState().loadGatewayModels(7, true);
    const state = useConfigStore.getState();
    assert.deepEqual(state.gatewayCatalogs[7].models, []);
    assert.deepEqual(state.config.localChannels.find((channel) => channel.id === "gateway:7")?.models, []);
    // 自动挑选的能力不会继续指向空目录的令牌，而是换到有该模型的令牌。
    assert.equal(state.config.imageChannelId, "gateway:8");
    assert.equal(state.config.gatewayAutoChannels?.image, true);
});

test("所有令牌都没有该模型时不允许生成", async () => {
    axios.defaults.adapter = async (config) => ({ data: { data: [] }, status: 200, statusText: "OK", headers: {}, config });
    await Promise.all([
        useConfigStore.getState().loadGatewayModels(7, true),
        useConfigStore.getState().loadGatewayModels(8, true),
    ]);
    const state = useConfigStore.getState();
    assert.equal(state.config.imageModel, "");
    assert.equal(state.isAiConfigReady(state.config, "gpt-image-2"), false);
});

test("模型请求失败保留错误状态而不是沿用上一次成功目录", async () => {
    axios.defaults.adapter = async () => { throw new Error("offline"); };
    await Promise.all([
        useConfigStore.getState().loadGatewayModels(7, true),
        useConfigStore.getState().loadGatewayModels(8, true),
    ]);
    assert.equal(useConfigStore.getState().gatewayCatalogs[7].status, "error");
    assert.equal(useConfigStore.getState().isAiConfigReady(useConfigStore.getState().config, "gpt-image-2"), false);
});

test("同一账户同令牌的并行模型请求去重", async () => {
    let calls = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    axios.defaults.adapter = async (config) => {
        calls++;
        await gate;
        return { data: { data: [{ id: "gpt-image-2", supported_endpoint_types: ["image-generation"] }] }, status: 200, statusText: "OK", headers: {}, config };
    };
    const first = useConfigStore.getState().loadGatewayModels(7, true);
    const second = useConfigStore.getState().loadGatewayModels(7, true);
    release();
    await Promise.all([first, second]);
    assert.equal(calls, 1);
});

test("换号后迟到的模型响应不回写新账户目录", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    axios.defaults.adapter = async (config) => {
        await gate;
        return { data: { data: [{ id: "previous-account-model" }] }, status: 200, statusText: "OK", headers: {}, config };
    };
    const pending = useConfigStore.getState().loadGatewayModels(7, true);
    useUserStore.setState({ gatewayUserId: "202", identityRevision: 2 });
    useConfigStore.getState().resetGateway();
    release();
    await pending;
    assert.deepEqual(useConfigStore.getState().gatewayCatalogs, {});
});

test("主站端点能力可以识别自定义名称的视频模型", () => {
    const channel = { protocol: "openai" as const, models: ["custom-model"], gatewayModels: [{ id: "custom-model", supportedEndpointTypes: ["openai-video"] }] };
    assert.deepEqual(selectableChannelModels(channel, "video"), ["custom-model"]);
    assert.deepEqual(selectableChannelModels(channel, "text"), []);
});

test("未声明媒体端点的视频渠道模型按模型名归类而不是被藏起来", () => {
    // 主站对 Seedance 这类渠道返回的是 openai/anthropic/gemini 等协议类型，
    // 不含 openai-video；此时不能因此把模型从视频里剔除。
    const channel = {
        protocol: "openai" as const,
        models: ["Seedance-2.0-720p官方版"],
        gatewayModels: [{ id: "Seedance-2.0-720p官方版", supportedEndpointTypes: ["openai", "openai-response", "anthropic", "gemini", "openai-alpha-search"] }],
    };
    assert.deepEqual(selectableChannelModels(channel, "video"), ["Seedance-2.0-720p官方版"]);
    assert.deepEqual(selectableChannelModels(channel, "text"), []);
});

test("声明了媒体端点的模型不会被同时归到其他能力", () => {
    const channel = { protocol: "openai" as const, models: ["gpt-image-2"], gatewayModels: [{ id: "gpt-image-2", supportedEndpointTypes: ["openai", "image-generation"] }] };
    assert.deepEqual(selectableChannelModels(channel, "image"), ["gpt-image-2"]);
    assert.deepEqual(selectableChannelModels(channel, "text"), []);
});

test("独立模式不要求网关目录或改变调用配置", () => {
    useUserStore.setState({ runtimeMode: "standalone", gatewayUserId: "", token: "" });
    const config = { ...defaultConfig, apiKey: "standalone-key" };
    assert.equal(captureGatewayExecution(config), config);
});
