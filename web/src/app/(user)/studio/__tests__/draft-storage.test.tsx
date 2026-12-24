import assert from "node:assert/strict";
import { after, test } from "node:test";
import { Window } from "happy-dom";
import type { DraftMap, SavedDrafts } from "../draft-media";
import type { DraftDriver } from "../use-draft-storage";

const window = new Window({ url: "http://localhost/studio?mode=image" });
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

const { render, act } = await import("@testing-library/react");
const { useDraftStorage } = await import("../use-draft-storage");
const { emptyDraft, emptyDrafts } = await import("../draft-media");
type Hook = ReturnType<typeof useDraftStorage>;

let current: Hook | null = null;
let notify: (text: string, tone?: string) => void = () => {};
const active = () => true;

function Probe({ storageKey, storage }: { storageKey: string; storage: DraftDriver }) {
    current = useDraftStorage(storageKey, active, notify, storage);
    return <output>{current.access}</output>;
}

function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<T>((ok, fail) => { resolve = ok; reject = fail; });
    return { promise, resolve, reject };
}

function memoryDriver(read: Promise<unknown>) {
    const writes: Array<{ key: string; value: SavedDrafts }> = [];
    const storage: DraftDriver = {
        getItem: () => read,
        setItem: (key, value) => { writes.push({ key, value }); return Promise.resolve(value); },
    };
    return { writes, storage };
}

async function settle() {
    await act(async () => {
        for (let i = 0; i < 4; i++) await Promise.resolve();
    });
}

async function edit(change: (all: DraftMap) => DraftMap) {
    await act(async () => { current!.setDrafts(change); });
    await settle();
}

test("读取本地草稿失败时仍可临时编辑，但不会自动写回覆盖原记录", async () => {
    const read = deferred<unknown>();
    const { writes, storage } = memoryDriver(read.promise);
    const messages: Array<[string, string | undefined]> = [];
    notify = (text, tone) => { messages.push([text, tone]); };
    const view = render(<Probe storageKey="drafts:guest" storage={storage} />);
    try {
        assert.equal(current?.editable, false);
        assert.equal(current?.access, "loading");
        assert.equal(writes.length, 0);
        read.reject(new Error("storage blocked"));
        await settle();
        assert.equal(current?.access, "memory");
        assert.equal(current?.editable, true);
        assert.equal(current?.issue, "read");
        assert.deepEqual(messages, [["本地草稿读取失败，本次修改仅保留在当前页面", "error"]]);
        assert.equal(writes.length, 0);
        await edit((all) => ({ ...all, image: { ...all.image, prompt: "临时修改" } }));
        assert.equal(current?.drafts.image.prompt, "临时修改");
        assert.equal(writes.length, 0);
    } finally { view.unmount(); current = null; }
});

test("正常读取后恢复图片和视频草稿，修改时保存精简后的参考图", async () => {
    const saved = {
        image: { ...emptyDraft("image"), prompt: "已有图片草稿", size: "3:4", refs: [{ id: "ref:1", name: "本地图", type: "image/png", dataUrl: "data:image/png;base64,xx", role: "reference", storageKey: "local:1" }] },
        video: { ...emptyDraft("video"), prompt: "已有视频草稿", firstFrameAt: 123, refs: [{ id: "image:9:1", name: "作品首帧", type: "image/png", dataUrl: "blob:frame", workId: "image:9:1", role: "first_frame" }] },
    };
    const { writes, storage } = memoryDriver(Promise.resolve(saved));
    const messages: Array<[string, string | undefined]> = [];
    notify = (text, tone) => { messages.push([text, tone]); };
    const view = render(<Probe storageKey="drafts:guest" storage={storage} />);
    try {
        await settle();
        assert.equal(current?.access, "ready");
        assert.equal(current?.editable, true);
        assert.equal(current?.issue, "");
        assert.equal(current?.drafts.image.prompt, "已有图片草稿");
        assert.equal(current?.drafts.video.prompt, "已有视频草稿");
        assert.equal(current?.drafts.video.firstFrameAt, 123);
        assert.deepEqual(messages, []);
        assert.equal(writes.length, 1);
        const first = writes[0].value.image.refs[0] as unknown as Record<string, unknown>;
        assert.equal("dataUrl" in first, false);
        assert.equal(first.storageKey, "local:1");
        assert.equal(first.url, undefined);
        const frame = writes[0].value.video.refs[0] as unknown as Record<string, unknown>;
        assert.equal("dataUrl" in frame, false);
        assert.equal(frame.workId, "image:9:1");
        assert.equal(frame.url, undefined);
        await edit((all) => ({ ...all, video: { ...all.video, prompt: "改过的视频草稿" } }));
        assert.equal(writes.length, 2);
        assert.equal(writes[1].key, "drafts:guest");
        assert.equal(writes[1].value.video.prompt, "改过的视频草稿");
        assert.equal(writes[1].value.image.prompt, "已有图片草稿");
    } finally { view.unmount(); current = null; }
});

test("连续编辑后离开再返回，等待同账号队列最后一次写入，不覆盖未保存的描述", async () => {
    const gate = deferred<void>();
    let saved: SavedDrafts | null = null;
    let reads = 0;
    const storage: DraftDriver = {
        getItem: async () => { reads++; return saved; },
        setItem: async (_, value) => { await gate.promise; saved = value; },
    };
    const first = render(<Probe storageKey="drafts:ordered" storage={storage} />);
    await settle();
    await edit(all => ({ ...all, image: { ...all.image, prompt: "第一版" } }));
    await edit(all => ({ ...all, image: { ...all.image, prompt: "最后一版" } }));
    first.unmount();
    const second = render(<Probe storageKey="drafts:ordered" storage={storage} />);
    try {
        assert.equal(reads, 1);
        gate.resolve();
        await settle();
        assert.equal(reads, 2);
        assert.equal(current?.drafts.image.prompt, "最后一版");
    } finally { second.unmount(); current = null; }
});

test("首次使用没有旧草稿时允许创建并保存", async () => {
    const { writes, storage } = memoryDriver(Promise.resolve(null));
    notify = () => {};
    const view = render(<Probe storageKey="drafts:guest" storage={storage} />);
    try {
        await settle();
        assert.equal(current?.access, "ready");
        assert.equal(current?.editable, true);
        assert.equal(writes.length, 1);
        assert.deepEqual(writes[0].value, emptyDrafts());
        await edit((all) => ({ ...all, image: { ...all.image, prompt: "第一张图" } }));
        assert.equal(writes.length, 2);
        assert.equal(writes[1].value.image.prompt, "第一张图");
        assert.equal(writes[1].value.video.prompt, "");
    } finally { view.unmount(); current = null; }
});

test("旧草稿残缺或格式异常时不写回，保留原记录并允许临时编辑", async () => {
    const cases: unknown[] = [
        "broken",
        { image: emptyDraft("image") },
        { image: { ...emptyDraft("image"), prompt: undefined }, video: emptyDraft("video") },
        { image: emptyDraft("image"), video: { ...emptyDraft("video"), refs: [{ role: "reference" }] } },
    ];
    for (const saved of cases) {
        const { writes, storage } = memoryDriver(Promise.resolve(saved));
        const messages: Array<[string, string | undefined]> = [];
        notify = (text, tone) => { messages.push([text, tone]); };
        const view = render(<Probe storageKey="drafts:guest" storage={storage} />);
        try {
            await settle();
            assert.equal(current?.access, "memory");
            assert.equal(current?.editable, true);
            assert.equal(current?.issue, "invalid");
            assert.equal(messages.length, 1);
            assert.match(messages[0][0], /无法识别/);
            assert.equal(writes.length, 0);
            await edit((all) => ({ ...all, image: { ...all.image, prompt: "临时草稿" } }));
            assert.equal(writes.length, 0);
        } finally { view.unmount(); current = null; }
    }
});

test("保存失败显示状态并保留草稿，下一次编辑成功后恢复自动保存", async () => {
    notify = () => {};
    let blocked = true;
    const storage: DraftDriver = {
        getItem: () => Promise.resolve(null),
        setItem: async (_, value) => {
            if (blocked) throw new Error("quota");
            return value;
        },
    };
    const view = render(<Probe storageKey="drafts:guest" storage={storage} />);
    try {
        await settle();
        assert.equal(current?.access, "ready");
        assert.equal(current?.issue, "write");
        await edit((all) => ({ ...all, image: { ...all.image, prompt: "空间不足时仍可编辑" } }));
        assert.equal(current?.drafts.image.prompt, "空间不足时仍可编辑");
        assert.equal(current?.issue, "write");
        blocked = false;
        await edit((all) => ({ ...all, video: { ...all.video, prompt: "恢复保存" } }));
        assert.equal(current?.drafts.image.prompt, "空间不足时仍可编辑");
        assert.equal(current?.issue, "");
    } finally { view.unmount(); current = null; }
});
