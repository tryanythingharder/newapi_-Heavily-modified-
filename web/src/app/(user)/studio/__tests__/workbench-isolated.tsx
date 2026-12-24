// 独立运行 bun run 'src/app/(user)/studio/__tests__/workbench-isolated.tsx'
// 真实工作台、确认和任务账本。替换网络、持久化及执行器，所有数据只在进程内。
import assert from "node:assert/strict";
// @ts-ignore Bun runtime
import { mock } from "bun:test";
import { Window } from "happy-dom";
import localforage from "localforage";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import type { ExecutionContext, StudioInput, StudioTask } from "@/stores/studio-types";

const frame = new Window({ url: "http://localhost/studio", settings: { disableJavaScriptFileLoading: true, disableCSSFileLoading: true, disableIframePageLoading: true } });
let requests = 0;
Object.assign(globalThis, {
    window: frame, document: frame.document, navigator: frame.navigator, location: frame.location,
    DocumentFragment: frame.DocumentFragment, MutationObserver: frame.MutationObserver, ResizeObserver: frame.ResizeObserver,
    HTMLSelectElement: frame.HTMLSelectElement, HTMLButtonElement: frame.HTMLButtonElement,
    HTMLElement: frame.HTMLElement, HTMLAnchorElement: frame.HTMLAnchorElement, Element: frame.Element, Node: frame.Node,
    Event: frame.Event, MouseEvent: frame.MouseEvent, KeyboardEvent: frame.KeyboardEvent, CustomEvent: frame.CustomEvent,
    getComputedStyle: frame.getComputedStyle.bind(frame), requestAnimationFrame: frame.requestAnimationFrame.bind(frame),
    cancelAnimationFrame: frame.cancelAnimationFrame.bind(frame), IS_REACT_ACT_ENVIRONMENT: true,
    fetch: () => { requests++; throw new Error("测试禁止访问网络"); },
});
const databases = new Map<string, Map<string, unknown>>();
let pauseRead: Promise<void> | undefined;
localforage.createInstance = ((options: LocalForageOptions) => {
    const name = options.storeName!;
    const entries = databases.get(name) || new Map<string, unknown>();
    databases.set(name, entries);
    return {
        keys: async () => [...entries.keys()],
        getItem: async (key: string) => {
            if (name === "image_generation_logs" && pauseRead) await pauseRead;
            return entries.get(key) ?? null;
        },
        setItem: async (key: string, value: unknown) => { entries.set(key, value); return value; },
    };
}) as typeof localforage.createInstance;
const rows = new Map<string, StudioTask>();
// 以微任务串行执行事务，请求回调追加的写入也在同一事务内，abort 不提交任何行。
function transaction() {
    const steps: (() => void)[] = [];
    const writes = new Map<string, StudioTask>();
    let aborted = false;
    function read<T>(value: () => T) {
        const request = { result: undefined as T | undefined, onsuccess: () => {} };
        steps.push(() => { request.result = structuredClone(value()); request.onsuccess(); });
        return request;
    }
    const store = {
        index: (name: string) => {
            assert.equal(name, "account");
            return { getAll: (key: string) => read(() => [...rows.values()].filter((row) => row.accountKey === key)) };
        },
        get: (id: string) => read(() => rows.get(id)),
        put: (row: StudioTask) => writes.set(row.attemptId, structuredClone(row)),
        add: (row: StudioTask) => {
            steps.push(() => {
                if (rows.has(row.attemptId) || writes.has(row.attemptId)) aborted = true;
                else store.put(row);
            });
        },
    };
    const tx = { objectStore: () => store, abort: () => { aborted = true; }, onabort: () => {}, oncomplete: () => {} };
    queueMicrotask(() => {
        for (const step of steps) if (!aborted) step();
        if (aborted) return tx.onabort();
        for (const [key, value] of writes) rows.set(key, value);
        tx.oncomplete();
    });
    return tx;
}
Object.defineProperty(globalThis, "indexedDB", { value: { open: () => {
    const request = { result: { transaction }, onsuccess: () => {} };
    queueMicrotask(() => request.onsuccess());
    return request;
} } });

const model = "gpt-image-2";
const tokens = [1, 2].map(id => ({ id, name: "测试" + id, group: "default" }));
const models = [{ id: model, supportedEndpointTypes: ["image-generation"] }];
const gateway = { embedded: true, usable: true, authenticated: true, locked: false, userId: "test", tokens, tokenId: 1, reason: "ok", baseUrl: "/mock" };
let price = 0.1;
const calls: string[] = [];
const finish = new Map<string, () => void>();
mock.module("@/services/api/gateway", () => ({ fetchGatewayConfig: async (id: number) => ({ ...gateway, tokenId: id }), fetchGatewayModels: async () => models }));
mock.module("@/services/api/studio-pricing", () => ({ fetchStudioPrices: async () => ({
    pricing: { group_ratio: { default: 1 }, data: [{ model_name: model, quota_type: 1, enable_groups: ["default"], model_price: price }] },
    status: { quota_display_type: "USD" },
}) }));
mock.module("@/app/(user)/studio/engine", () => ({
    executeStudio: async (input: StudioInput, ctx: ExecutionContext) => {
        calls.push(input.label);
        await new Promise<void>(resolve => finish.set(input.label, resolve));
        const id = ctx.attemptId;
        databases.get("image_generation_logs")!.set(id + ":gateway:test", { id, model, prompt: input.label, status: "成功", createdAt: Date.now(), images: [{ id: "a", dataUrl: "blob:" + id }] });
        return "image:" + id + ":a";
    },
}));
const { useUserStore } = await import("@/stores/use-user-store");
const { useConfigStore } = await import("@/stores/use-config-store");
const { bindStudioTasks, useStudioTasks } = await import("@/stores/studio-tasks");
const { submitCreation } = await import("../creation-batch");
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query");
const { render, fireEvent, act, cleanup, within } = await import("@testing-library/react/pure");
const { default: StudioWorkbench } = await import("../workbench");
const { StudioWorks } = await import("../works");
const { sendToStudio } = await import("../studio-session");
useUserStore.getState().setGatewaySession("test");
const localChannels = tokens.map(({ id, name }) => ({ id: "gateway:" + id, name, apiKey: "", baseUrl: "/mock", protocol: "openai" as const, models: [model], gatewayModels: models }));
const catalog = { status: "ready" as const, models };
useConfigStore.setState({ gateway, gatewayCatalogs: { 1: catalog, 2: catalog }, config: {
    ...useConfigStore.getState().config, imageChannelId: "gateway:1", imageModel: model, localChannels,
} });
const stop = bindStudioTasks();
const state = useStudioTasks.getState;
const tick = () => new Promise<void>(resolve => setTimeout(resolve, 2));
async function until(check: () => boolean) {
    for (let i = 0; i < 80 && !check(); i++) await act(tick);
    assert.ok(check(), state().error || "等待状态超时");
}
const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
let href = "";
const router = { push: (url: string) => { href = url; } } as AppRouterInstance;
const studio = (path = "/studio?mode=image") => render(<AppRouterContext.Provider value={router}>
    <SearchParamsContext.Provider value={new URL(path, "http://localhost").searchParams}>
        <QueryClientProvider client={client}><StudioWorkbench /></QueryClientProvider>
    </SearchParamsContext.Provider>
</AppRouterContext.Provider>);
try {
    await until(() => state().ready);
    const input: StudioInput = { label: "本机参考", source: "studio", kind: "image", model, channelId: "gateway:1", prompt: "晴天", size: "1:1", quality: "auto", refs: [
        { role: "reference", id: "a", name: "原件", storageKey: "key", type: "image/png", dataUrl: "blob:local" },
    ] };
    for (const op of ["cancel", "abort", "invalid", "price"] as const) {
        let valid = true;
        const controller = new AbortController();
        const result = submitCreation([input], "gateway:test", () => valid, controller.signal);
        await until(() => !!state().review);
        const review = state().review!;
        assert.equal(review.items[0].input?.refs[0].dataUrl, "");
        if (op === "abort") controller.abort();
        else {
            if (op === "invalid") valid = false;
            if (op === "price") price = 0.2;
            review.answer(op !== "cancel", true);
        }
        assert.equal((await result).ok, false);
        assert.equal(rows.size, 0);
        assert.equal(calls.length, 0);
        assert.equal(state().review, undefined);
        price = 0.1;
    }
    console.log("PASS 取消、卸载、参数失效、价格变化不入队");
    const view = studio();
    const prompt = view.getByLabelText("提示词") as HTMLTextAreaElement;
    const main = view.container.querySelector("main")!;
    await until(() => !prompt.disabled);
    fireEvent.change(prompt, { target: { value: "晴天球场" } });
    fireEvent.change(view.getByLabelText("图片数量"), { target: { value: "3" } });
    fireEvent.compositionStart(prompt);
    fireEvent.keyDown(prompt, { key: "Enter", ctrlKey: true });
    fireEvent.compositionEnd(prompt);
    await act(tick);
    assert.equal(state().review, undefined);
    const request = async () => {
        fireEvent.click(view.getByText("生成图片"));
        await until(() => !!state().review);
        assert.equal(state().review!.items.length, 3);
        assert.equal(main.dataset.docked, "false");
        return state().review!;
    };
    const first = await request();
    await act(async () => { await useConfigStore.getState().selectGatewayToken("image", 2); });
    await act(async () => { first.answer(true, true); await tick(); });
    assert.equal(rows.size, 0);
    assert.equal(main.dataset.docked, "false");
    const review = await request();
    await act(async () => { review.answer(true, true); review.answer(true, true); await tick(); });
    await until(() => main.dataset.docked === "true" && finish.size >= 2);
    assert.equal(view.getByLabelText("提示词") === prompt, true);
    assert.equal(prompt.value, "晴天球场");
    assert.equal(rows.size, 3);
    assert.ok([...rows.values()].every(t => t.batchId === review.id && t.tokenId === 2));
    const grid = view.container.querySelector('[data-count="3"]')!;
    assert.equal(grid.children.length, 3);
    fireEvent.change(prompt, { target: { value: "继续输入" } });
    const labels = review.items.map(item => item.label);
    for (const i of [1, 0, 2]) {
        await until(() => finish.has(labels[i]));
        await act(async () => { finish.get(labels[i])!(); await tick(); });
        await until(() => grid.children[i]?.querySelector("img")?.alt === labels[i]);
    }
    assert.deepEqual(Array.from(grid.querySelectorAll("img"), img => img.alt), labels);
    assert.equal(prompt.value, "继续输入");
    assert.equal(calls.length, 3);
    console.log("PASS 输入法保护、同组换令牌失效、仅确认后停靠、三项乱序返回与继续编辑");
    view.unmount();
    const list = render(<AppRouterContext.Provider value={router}><StudioWorks /></AppRouterContext.Provider>);
    fireEvent.click(await list.findByLabelText("预览图像 " + labels[1]));
    fireEvent.click(within(list.getByLabelText("作品预览")).getByText("继续创作"));
    assert.equal(href, "/studio?mode=image&from=work");
    list.unmount();
    const target = studio(href);
    const field = target.getByLabelText("提示词") as HTMLTextAreaElement;
    const append = await target.findByText("追加描述");
    assert.equal(field.value, "继续输入");
    fireEvent.click(append);
    assert.equal(field.value, "继续输入\n" + labels[1]);
    fireEvent.click(target.getByText("撤销"));
    assert.equal(field.value, "继续输入");
    target.unmount();
    let release!: () => void;
    pauseRead = new Promise(resolve => { release = resolve; });
    const id = [...rows.values()][0].workId!;
    const scope = { active: () => true, session: { namespace: "gateway:test", accountKey: "gateway:test", revision: useUserStore.getState().identityRevision } };
    const late = studio(sendToStudio(scope, { kind: "work", id, mode: "image", use: "text" }));
    const last = late.getByLabelText("提示词") as HTMLTextAreaElement;
    await until(() => !last.disabled);
    fireEvent.change(last, { target: { value: "读取时输入" } });
    await act(async () => { release(); await tick(); });
    assert.equal(last.value, "读取时输入\n" + labels[0]);
    fireEvent.click(late.getByText("撤销"));
    assert.equal(last.value, "读取时输入");
    assert.equal(requests, 0);
    console.log("PASS 作品库带回原草稿、追加、撤销、异步读取期间新输入保留，全程零网络");
} finally {
    cleanup(); stop?.(); client.clear(); frame.close();
}
