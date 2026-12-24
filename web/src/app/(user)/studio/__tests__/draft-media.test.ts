import assert from "node:assert/strict";
import { test } from "node:test";
import { studioCapabilities } from "../capabilities";
import { emptyDraft, frameProblem, parseStoredDrafts, preferredPreview, safeRefs, withWork, type Ref } from "../draft-media";
import type { StudioItem } from "../store";

const image: StudioItem = { id: "image:log:1", kind: "image", url: "blob:example", prompt: "静物", storageKey: "original", model: "gpt-image-2", createdAt: 1, status: "成功" };
const ref = (role: string): Ref => ({ id: role, name: role, type: "image/png", role, dataUrl: "blob:" + role });
const kling = "kling-3.0-turbo";
const check = (draft: ReturnType<typeof emptyDraft>, model = kling) => frameProblem(draft, studioCapabilities("video", model), model);

test("图片做成视频只替换首帧，保留独立镜头描述、尾帧与其他素材", () => {
    const photo = { ...emptyDraft("image"), prompt: "原图片提示词", refs: [ref("reference")] };
    const video = { ...emptyDraft("video"), prompt: "推镜头", refs: [ref("first_frame"), ref("last_frame"), ref("reference")] };
    const original = structuredClone({ photo, video });
    const next = withWork(video, image, "video");
    assert.deepEqual({ photo, video }, original);
    assert.deepEqual(next.refs.map((v) => v.role), ["first_frame", "last_frame", "reference"]);
    assert.equal(next.refs[0].workId, image.id);
    assert.equal(next.refs[0].storageKey, image.storageKey);
    assert.equal(next.prompt, "推镜头");
    assert.equal(check(next), "");
    assert.deepEqual(withWork(next, image, "video"), next);
});

test("同一图片可同时用作首尾帧，重复做成视频只替换首帧", () => {
    const last = { ...ref("last_frame"), id: image.id, workId: image.id };
    const video = { ...emptyDraft("video"), refs: [last, ref("reference")] };
    const next = withWork(withWork(video, image, "video"), image, "video");
    assert.deepEqual(next.refs.map((v) => v.role), ["first_frame", "last_frame", "reference"]);
    assert.deepEqual(next.refs[1], last);
    assert.equal(check(next), "");
    const photo = withWork(emptyDraft("image"), image, "image");
    assert.deepEqual(withWork(photo, image, "image"), photo);
});

test("先展示新选首帧，迟到的旧视频不能覆盖，新成功视频接替首帧", () => {
    const old = { id: "video:old", createdAt: 50 };
    const fresh = { id: "video:new", createdAt: 110 };
    const draft = withWork(emptyDraft("video"), image, "video", 100);
    assert.equal(preferredPreview(undefined), "examples");
    assert.equal(preferredPreview(old), old.id);
    assert.equal(preferredPreview(undefined, draft.firstFrameAt), "frame");
    assert.equal(preferredPreview(old, draft.firstFrameAt), "frame");
    assert.equal(preferredPreview(fresh, draft.firstFrameAt), fresh.id);
    const chosenAgain = withWork(draft, image, "video", 120);
    assert.equal(preferredPreview(fresh, chosenAgain.firstFrameAt), "frame");
});

test("空草稿带入图片时填充文案，首帧能力缺失时保留素材并明确提示", () => {
    const draft = withWork(emptyDraft("video"), image, "video");
    assert.equal(draft.prompt, image.prompt);
    assert.match(check(draft, "grok-imagine-video"), /不支持首帧/);
    assert.equal(draft.refs[0].role, "first_frame");
    assert.equal(withWork(emptyDraft("image"), image, "image").refs[0].role, "reference");
});

test("费用确认前拦截无首帧的尾帧、重复角色、模型不支持的混用和时长", () => {
    const draft = emptyDraft("video");
    assert.match(check({ ...draft, refs: [ref("last_frame")] }), /先添加首帧/);
    assert.match(check({ ...draft, refs: [ref("first_frame"), ref("first_frame")] }), /各限/);
    assert.match(check({ ...draft, refs: [ref("first_frame"), ref("reference")] }, "veo-3.1"), /混用/);
    assert.match(check({ ...draft, seconds: 6, refs: [ref("reference")] }, "veo-3.1"), /8 秒/);
    assert.equal(check({ ...draft, seconds: 8, refs: [ref("reference")] }, "veo-3.1"), "");
});

test("本地草稿解析区分首次为空、可恢复与损坏记录", () => {
    assert.deepEqual(parseStoredDrafts(null), { state: "empty" });
    assert.deepEqual(parseStoredDrafts(undefined), { state: "empty" });
    const image = { ...emptyDraft("image"), prompt: "图", refs: [{ id: "a", name: "图", type: "image/png", dataUrl: "data:x", role: "reference" }] };
    const video = { ...emptyDraft("video"), prompt: "视", firstFrameAt: 7 };
    const saved = parseStoredDrafts({ image, video, extra: true });
    assert.equal(saved.state, "saved");
    if (saved.state === "saved") {
        assert.equal(saved.drafts.image.prompt, "图");
        assert.equal(saved.drafts.video.firstFrameAt, 7);
        assert.equal(saved.drafts.image.refs[0].id, "a");
    }
    for (const invalid of ["broken", [], { image }, { image, video: { ...video, refs: "bad" } }, { image: { ...image, prompt: 1 }, video }, { image, video: { ...video, refs: [{ role: "first_frame" }] } }])
        assert.deepEqual(parseStoredDrafts(invalid), { state: "invalid" });
});

test("保存参考图时去掉临时数据，只留作品和本地素材键", () => {
    const saved = safeRefs([
        { id: "a", name: "本地", type: "image/png", dataUrl: "data:x", storageKey: "local:a", role: "reference", url: "blob:x" },
        { id: "b", name: "作品", type: "image/png", dataUrl: "blob:y", workId: "image:1:2", role: "first_frame" },
        { id: "c", name: "远程", type: "image/png", dataUrl: "data:z", role: "reference", url: "https://example.com/c.png" },
    ]);
    assert.equal("dataUrl" in saved[0], false);
    assert.equal(saved[0].storageKey, "local:a");
    assert.equal(saved[0].url, undefined);
    assert.equal(saved[1].workId, "image:1:2");
    assert.equal(saved[1].url, undefined);
    assert.equal(saved[2].url, "https://example.com/c.png");
});
