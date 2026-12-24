import assert from "node:assert/strict";
import { after, afterEach, beforeEach, test } from "node:test";
import { Window } from "happy-dom";
import localforage from "localforage";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { takeTransfer } from "../studio-session";

// 只用内存中的账号、日志与路由。不要访问实际媒体、宿主或服务。
const frame = new Window({ url: "http://localhost/studio/works" });
const globals = {
    window: frame, document: frame.document, navigator: frame.navigator, location: frame.location,
    HTMLAnchorElement: frame.HTMLAnchorElement, HTMLElement: frame.HTMLElement, Element: frame.Element, Node: frame.Node, Event: frame.Event,
    MouseEvent: frame.MouseEvent, KeyboardEvent: frame.KeyboardEvent, IS_REACT_ACT_ENVIRONMENT: true,
    fetch: () => { throw new Error("作品测试不应发送请求"); },
};
const previous = Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
Object.assign(globalThis, globals);
const stores = new Map<string, Map<string, unknown>>();
const createInstance = localforage.createInstance;
localforage.createInstance = ((options: LocalForageOptions) => {
    const entries = new Map<string, unknown>();
    stores.set(options.storeName!, entries);
    return {
        keys: async () => [...entries.keys()],
        getItem: async (key: string) => entries.get(key) ?? null,
        setItem: async (key: string, value: unknown) => { entries.set(key, value); return value; },
    };
}) as typeof localforage.createInstance;
const { cleanup, fireEvent, render, within } = await import("@testing-library/react/pure");
const { useUserStore } = await import("@/stores/use-user-store");
const { StudioWorks } = await import("../works");
const pushes: string[] = [];
const router = { push: (href: string) => { pushes.push(href); } } as AppRouterInstance;
const list = (compact = false) => render(<AppRouterContext.Provider value={router}><StudioWorks compact={compact} /></AppRouterContext.Provider>);
const work = (i: number) => ({ id: String(i), prompt: "山景" + i, model: "model", status: "成功", createdAt: 1000 + i, images: [{ id: "a", dataUrl: "blob:test" + i }] });
function account(name = "a") {
    useUserStore.setState(state => ({ isReady: true, runtimeMode: "embedded", gatewayUserId: name, identityRevision: state.identityRevision + 1 }));
}
beforeEach(() => {
    pushes.length = 0;
    account();
    for (const store of stores.values()) store.clear();
    for (let i = 1; i <= 32; i++) stores.get("image_generation_logs")!.set(i + ":gateway:a", work(i));
});
afterEach(() => cleanup());
after(() => {
    localforage.createInstance = createInstance;
    frame.close();
    for (const [key, descriptor] of previous) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else Reflect.deleteProperty(globalThis, key);
    }
});

test("本页选择、分页、排序、搜索、滚动和预览可以恢复，换号后清空", async () => {
    const first = list();
    await first.findByLabelText("预览图像 山景32");
    fireEvent.change(first.getByLabelText("搜索提示词或模型"), { target: { value: "山景" } });
    fireEvent.click(first.getByText("最新优先"));
    fireEvent.click(await first.findByText("下一页"));
    const button = await first.findByLabelText("预览图像 山景31");
    fireEvent.click(first.getByLabelText("选择图片 山景31"));
    const main = first.container.querySelector("main")!;
    main.scrollTop = 135;
    fireEvent.scroll(main);
    fireEvent.click(button);
    first.unmount();
    const back = list();
    const dialog = await back.findByLabelText("作品预览");
    assert.equal(back.container.querySelector("main")!.scrollTop, 135);
    assert.equal((back.getByLabelText("搜索提示词或模型") as HTMLInputElement).value, "山景");
    assert.ok(back.getByText("最早优先"));
    assert.ok(back.getByText("本页已选 1 件"));
    assert.ok(within(dialog).getByText("山景31"));
    fireEvent.keyDown(dialog, { key: "ArrowRight" });
    assert.ok(within(dialog).getByText("山景32"));
    fireEvent.keyDown(dialog, { key: "Escape" });
    assert.equal(back.queryByLabelText("作品预览"), null);
    assert.equal(document.activeElement === back.getByLabelText("预览图像 山景31"), true);
    back.unmount();
    account("b");
    const other = list();
    assert.ok(await other.findByText("还没有作品"));
    assert.equal((other.getByLabelText("搜索提示词或模型") as HTMLInputElement).value, "");
    assert.equal(other.queryByLabelText("批量操作"), null);
});

test("仅已完成可用作品可选，本页超过 12 件仍可打包图片，不可转入画布", async () => {
    stores.get("video_generation_logs")!.set("v:gateway:a", { ...work(33), id: "v", video: { url: "blob:video" } });
    stores.get("image_generation_logs")!.set("34:gateway:a", { ...work(34), status: "生成中" });
    const view = list();
    const video = await view.findByLabelText("选择视频 山景33");
    assert.equal(view.queryByLabelText("选择图片 山景34"), null);
    assert.equal(view.queryByLabelText("批量操作"), null);
    fireEvent.click(video);
    const button = view.getByText("用所选作品新建画布");
    assert.equal(button.hasAttribute("disabled"), false);
    fireEvent.click(view.getByText("全选本页图片"));
    assert.equal(button.hasAttribute("disabled"), true);
    assert.ok(view.getByText(/打包下载原图.*28 张/));
    fireEvent.click(view.getByText("下一页"));
    await view.findByLabelText("预览图像 山景1");
    assert.equal(view.queryByLabelText("批量操作"), null);
});

test("失效的视频和图片仍可预览描述，禁用下载、参考和转入，创作只交接精确 ID", async () => {
    stores.get("video_generation_logs")!.set("v:gateway:a", { ...work(33), id: "v", video: { url: "" } });
    const view = list();
    fireEvent.click(await view.findByLabelText("预览视频 山景33"));
    const dialog = within(view.getByLabelText("作品预览"));
    assert.ok(dialog.getByText("山景33"));
    assert.ok(dialog.getByText("下载视频").hasAttribute("disabled"));
    assert.ok(dialog.getByText("转入本机画布").hasAttribute("disabled"));
    fireEvent.click(dialog.getByLabelText("下一件作品"));
    fireEvent.click(dialog.getByText("做视频"));
    assert.deepEqual(pushes, ["/studio?mode=video&from=work"]);
    const session = { namespace: "gateway:a", accountKey: "gateway:a", revision: useUserStore.getState().identityRevision };
    assert.deepEqual(takeTransfer({ session, active: () => true }, "video", "work"), { kind: "work", id: "image:32:a", mode: "video", use: "first_frame" });
    fireEvent.error(dialog.getByAltText("山景32"));
    assert.ok(dialog.getByText("下载原图").hasAttribute("disabled"));
    assert.ok(dialog.getByText("做视频").hasAttribute("disabled"));
    assert.ok(dialog.getByText("加入素材").hasAttribute("disabled"));
    assert.ok(dialog.getByText("山景32"));
    assert.equal(pushes.length, 1);
});

test("独立预览引导下载后手动导入，参数、参考和电商套图只在点击后交接", async () => {
    useUserStore.setState({ runtimeMode: "standalone", gatewayUserId: "" });
    stores.get("image_generation_logs")!.set("1:account:local-guest", work(1));
    const view = list();
    fireEvent.click(await view.findByLabelText("预览图像 山景1"));
    const dialog = within(view.getByLabelText("作品预览"));
    assert.ok(dialog.getByText(/独立预览请先下载/));
    assert.ok(dialog.getByText("转入本机画布").hasAttribute("disabled"));
    assert.equal(dialog.getByText("下载原图").hasAttribute("disabled"), false);
    assert.deepEqual(pushes, []);
    const session = { namespace: "local-guest", accountKey: "local-guest", revision: useUserStore.getState().identityRevision };
    for (const [label, use] of [["继续创作", "settings"], ["用作参考图", "reference"]]) {
        fireEvent.click(dialog.getByText(label));
        assert.deepEqual(takeTransfer({ session, active: () => true }, "image", "work"), { kind: "work", id: "image:1:a", mode: "image", use });
    }
    fireEvent.click(dialog.getByText("做电商套图"));
    assert.equal(pushes.at(-1), "/studio/ecommerce?workId=image%3A1%3Aa");
});

test("紧凑模式保持 12 件上限和全部作品链接，不显示批量工具", async () => {
    const view = list(true);
    assert.equal((await view.findByText("查看全部作品")).getAttribute("href"), "/studio/works");
    assert.equal(view.getAllByLabelText(/^预览图像/).length, 12);
    assert.equal(view.queryByLabelText(/^选择图片/), null);
});
