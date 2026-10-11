import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { Window } from "happy-dom";
import { createElement } from "react";
import axios from "axios";

const window = new Window({ url: "http://localhost/canvas" });
Object.assign(globalThis, {
    window, document: window.document, navigator: window.navigator,
    HTMLElement: window.HTMLElement, Element: window.Element, Node: window.Node,
    SVGElement: window.SVGElement, ShadowRoot: window.ShadowRoot,
    DocumentFragment: window.DocumentFragment, MutationObserver: window.MutationObserver,
    Event: window.Event, CustomEvent: window.CustomEvent, MouseEvent: window.MouseEvent,
    PointerEvent: window.PointerEvent, getComputedStyle: window.getComputedStyle.bind(window),
    ResizeObserver: window.ResizeObserver, requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window), IS_REACT_ACT_ENVIRONMENT: true,
});

const { cleanup, fireEvent, render: renderUI, screen, waitFor } = await import("@testing-library/react");
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query");
function render(ui: Parameters<typeof renderUI>[0]) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    return renderUI(createElement(QueryClientProvider, { client }, ui));
}
const { App } = await import("antd");
const { ModelPicker } = await import("../model-picker");
const { GatewayTokenSelector } = await import("../gateway-token-selector");
const { defaultConfig, useConfigStore } = await import("@/stores/use-config-store");
const { useUserStore } = await import("@/stores/use-user-store");
const originalAdapter = axios.defaults.adapter;

beforeEach(() => {
    useUserStore.setState({ runtimeMode: "embedded", gatewayUserId: "101", token: "gateway-session", isReady: true, identityRevision: 1 });
    const models = [{ id: "gpt-image-2", supportedEndpointTypes: ["image-generation"] }];
    useConfigStore.setState({
        gateway: {
            embedded: true, locked: true, authenticated: true, usable: true, reason: "ok", userId: "101", tokenId: 7,
            baseUrl: "/canvas/api/gateway/relay/v1", tokens: [{ id: 7, name: "图片A", group: "standard" }, { id: 8, name: "图片B", group: "premium" }],
        },
        gatewayCatalogs: { 7: { status: "ready", models }, 8: { status: "ready", models } },
        config: {
            ...defaultConfig, model: "gpt-image-2", imageModel: "gpt-image-2", imageChannelId: "gateway:7", videoChannelId: "gateway:7",
            localChannels: [
                { id: "gateway:7", protocol: "openai", name: "图片A · standard", baseUrl: "/canvas/api/gateway/relay/v1", apiKey: "", models: ["gpt-image-2"], gatewayModels: models },
                { id: "gateway:8", protocol: "openai", name: "图片B · premium", baseUrl: "/canvas/api/gateway/relay/v1", apiKey: "", models: ["gpt-image-2"], gatewayModels: models },
            ],
        },
    });
});

afterEach(() => {
    cleanup();
    axios.defaults.adapter = originalAdapter;
    useConfigStore.getState().resetGateway();
});

test("同名模型在节点选择器中展示令牌分组且键盘选择不混淆", async () => {
    let selected: { model: string; channelId?: string } | undefined;
    render(createElement(ModelPicker, { config: useConfigStore.getState().config, value: "gpt-image-2", channelId: "gateway:7", capability: "image", onChange: (model, channelId) => { selected = { model, channelId }; } }));
    const trigger = screen.getByRole("combobox", { name: "选择模型及调用令牌" });
    assert.match(trigger.textContent || "", /图片A/);
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    const option = await screen.findByRole("option", { name: /图片B/ });
    fireEvent.click(option);
    await waitFor(() => assert.deepEqual(selected, { model: "gpt-image-2", channelId: "gateway:8" }));
});

test("带独立令牌选择器的行只列当前令牌的模型，不再重复出现同名模型", async () => {
    render(createElement(ModelPicker, { config: useConfigStore.getState().config, value: "gpt-image-2", channelId: "gateway:7", capability: "image", tokenScoped: true, onChange: () => undefined }));
    const trigger = screen.getByRole("combobox", { name: "选择模型及调用令牌" });
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    const options = await screen.findAllByRole("option", { name: /gpt-image-2/ });
    assert.equal(options.length, 1);
    assert.doesNotMatch(trigger.textContent || "", /图片B/);
});

test("失效节点选择显示错误且不触发自动换令牌", async () => {
    let changes = 0;
    render(createElement(ModelPicker, { config: useConfigStore.getState().config, value: "gpt-image-2", channelId: "gateway:99", capability: "image", onChange: () => { changes++; } }));
    const trigger = screen.getByRole("combobox", { name: "选择模型及调用令牌" });
    assert.equal(trigger.getAttribute("aria-invalid"), "true");
    assert.match(trigger.textContent || "", /不可用/);
    assert.equal(changes, 0);
});

test("分类令牌选择只改变对应能力并展示令牌分组", async () => {
    render(createElement(App, null, createElement(GatewayTokenSelector, { capability: "image" })));
    const input = screen.getByRole("combobox", { name: "图片调用令牌" });
    fireEvent.mouseDown(input);
    const labels = await screen.findAllByText("图片B · premium");
    fireEvent.click(labels.find((node) => node.classList.contains("ant-select-item-option-content")) || labels[0]);
    await waitFor(() => assert.equal(useConfigStore.getState().config.imageChannelId, "gateway:8"));
    assert.equal(useConfigStore.getState().config.videoChannelId, "gateway:7");
});

test("模型目录加载失败在分类设置中显示可操作错误", async () => {
    useConfigStore.setState({ gatewayCatalogs: { 7: { status: "error", models: [], error: "模型加载失败，请重试" } } });
    render(createElement(App, null, createElement(GatewayTokenSelector, { capability: "image" })));
    assert.match(screen.getByRole("alert").textContent || "", /模型加载失败/);
    assert.equal(screen.getByRole("button", { name: "刷新图片令牌与模型" }).hasAttribute("disabled"), false);
});
