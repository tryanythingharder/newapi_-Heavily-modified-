import assert from "node:assert/strict";
import { after, test } from "node:test";
import { Window } from "happy-dom";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import type { LibraryItem } from "../works-library";

const window = new Window({ url: "http://localhost/studio?mode=video" });
const browserGlobals = {
    window, document: window.document, navigator: window.navigator,
    HTMLElement: window.HTMLElement, Element: window.Element, Node: window.Node,
    Event: window.Event, MouseEvent: window.MouseEvent, IS_REACT_ACT_ENVIRONMENT: true,
};
const previous = Object.keys(browserGlobals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
Object.assign(globalThis, browserGlobals);
after(() => {
    window.close();
    for (const [key, descriptor] of previous) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else Reflect.deleteProperty(globalThis, key);
    }
});
const { render, fireEvent, within } = await import("@testing-library/react");
const { PreviewStage } = await import("../preview-stage");

test("视频预览可在输入、示例、旧作品间切换，主动选择首帧后新结果不会抢占预览", () => {
    const previous: LibraryItem = { id: "video:1", kind: "video", prompt: "旧镜头", url: "blob:previous", model: "test", status: "成功", createdAt: 50 };
    const next = { ...previous, id: "video:2", prompt: "新镜头", url: "blob:next", createdAt: 120 };
    const frame = { id: "image:1:a", name: "首帧", type: "image/png", dataUrl: "blob:frame", role: "first_frame" };
    const noop = () => {};
    const prompts: string[] = [];
    function stage(works: LibraryItem[]) {
        return <AppRouterContext.Provider value={{} as AppRouterInstance}>
            <PreviewStage mode="video" works={works} imageDownload={{ busy: false, download: noop }} firstFrame={frame} firstFrameAt={100} refresh={noop} insert={(text) => prompts.push(text)} reuse={noop} toVideo={noop} />
        </AppRouterContext.Provider>;
    }
    const view = render(stage([]));
    const player = () => view.container.querySelector("video[controls]")?.getAttribute("src");
    const input = () => view.getByAltText("当前视频首帧").getAttribute("src");
    try {
        assert.equal(input(), frame.dataUrl);
        assert.equal(view.queryByText("下载原图"), null);
        view.rerender(stage([previous]));
        assert.equal(input(), frame.dataUrl);
        fireEvent.click(view.getByText("最近作品"));
        assert.equal(player(), previous.url);
        assert.equal(view.queryByText("下载原图"), null);
        fireEvent.click(view.getByText("镜头示例"));
        assert.equal(view.container.querySelectorAll("article").length, 4);
        fireEvent.click(view.getByLabelText("使用运镜描述 · 穿越峡谷"));
        assert.match(prompts[0], /平稳向前推进/);
        fireEvent.click(view.getByText("首帧预览 · 输入素材"));
        assert.equal(input(), frame.dataUrl);
        view.rerender(stage([next, previous]));
        assert.equal(input(), frame.dataUrl);
        fireEvent.click(view.getByText("最近作品"));
        assert.equal(player(), next.url);
        assert.equal(view.container.querySelectorAll("video").length, 1);
        fireEvent.click(view.getByText("首帧预览 · 输入素材"));
        assert.equal(input(), frame.dataUrl);
    } finally { view.unmount(); }
});

test("画册示例只填文字，真实图片按当前选择单张下载，放大时不受新结果影响", () => {
    const item: LibraryItem = { id: "image:1", kind: "image", prompt: "人像", url: "blob:portrait", model: "test", status: "成功", createdAt: 10 };
    const next = { ...item, id: "image:2", prompt: "风景", url: "blob:landscape", createdAt: 20 };
    const downloads: LibraryItem[][] = [];
    const prompts: string[] = [];
    function stage(works: LibraryItem[], busy = false) {
        return <AppRouterContext.Provider value={{} as AppRouterInstance}>
            <PreviewStage mode="image" works={works} imageDownload={{ busy, download: (items) => downloads.push(items) }}
                insert={(text) => prompts.push(text)} refresh={() => {}} reuse={() => assert.fail()} toVideo={() => assert.fail()} />
        </AppRouterContext.Provider>;
    }
    const view = render(stage([]));
    try {
        const covers = () => Array.from(view.container.querySelectorAll("article img"), (img) => img.getAttribute("src"));
        const photos = covers();
        assert.equal(new Set(photos).size, 4);
        assert.deepEqual(photos.map(p => p?.split("/").at(-1)), ["look.webp", "studio.webp", "lake.webp", "tide.webp"]);
        assert.ok(photos[0]?.endsWith("/studio/look.webp"));
        assert.equal(view.queryByText("下载原图"), null);
        fireEvent.click(view.getByLabelText("使用提示词 · 日光街拍"));
        assert.equal(prompts.length, 1);
        assert.match(prompts[0], /时尚杂志/);
        fireEvent.click(view.getByText("换一组"));
        assert.notEqual(covers()[0], photos[0]);
        assert.deepEqual(downloads, []);
        view.rerender(stage([next, item], true));
        assert.equal(view.getByText("下载中…").hasAttribute("disabled"), true);
        view.rerender(stage([next, item]));
        fireEvent.click(view.getByText("下载原图"));
        assert.deepEqual(downloads, [[next]]);
        fireEvent.click(view.getByLabelText(item.prompt));
        fireEvent.click(view.getByLabelText("放大预览"));
        view.rerender(stage([{ ...next, id: "image:3", createdAt: 30 }, next, item]));
        const dialog = view.container.querySelector("dialog")!;
        assert.equal(within(dialog).getByAltText(item.prompt).getAttribute("src"), item.url);
        fireEvent.click(within(dialog).getByText("下载原图"));
        assert.deepEqual(downloads, [[next], [item]]);
    } finally { view.unmount(); }
});
