import { test } from "node:test";
import assert from "node:assert/strict";
import type { StudioInput, StudioTask } from "@/stores/studio-types";
import { batchSlots, frozenInput } from "../creation-batch";
import { compatibleParams, imageProposal, mediaProblem, maxBytes, reusableSettings } from "../creation-draft";
import { emptyDraft, type Ref } from "../draft-media";
import { sendToStudio, takeTransfer } from "../studio-session";

const ref: Ref = { id: "id:2", storageKey: "local:2", role: "reference", type: "image/png", name: "原件", dataUrl: "blob:preview", bytes: 1024 };
const input: StudioInput = { source: "studio", kind: "image", model: "gpt-image-2", channelId: "test", label: "图片创作 1", prompt: "测试", size: "1:1", quality: "auto", refs: [ref], targetId: "studio:image" };

test("同一张图仅在选择支持的用途后使用，首帧替换显式提示，旧草稿不被修改", () => {
    const old = { ...emptyDraft("video"), prompt: "原镜头" };
    for (const name of ["grok-imagine-video", "grok-imagine-video-1.5", "seedance-2.0-mini官方版"]) {
        assert.match(imageProposal(old, "video", name, [ref], "first_frame").error, /不支持首帧/);
        assert.equal(imageProposal(old, "video", name, [ref], "reference").error, "");
    }
    const first = imageProposal(old, "video", "minimax-h3-768p", [ref], "first_frame");
    assert.deepEqual(first.labels, ["画质改为 768"]);
    const other = { ...ref, id: "id:3" };
    const next = imageProposal(first.draft, "video", "minimax-h3-768p", [other], "first_frame");
    assert.deepEqual(next.labels, ["替换已有首帧"]);
    assert.equal(next.draft.prompt, "原镜头");
    assert.equal(next.draft.refs[0].id, other.id);
    assert.equal(first.draft.refs[0].id, ref.id);
    assert.deepEqual(old.refs, []);
});

test("未知模型、尾帧、混用、Veo 格式和 24 MB 上限在提交前检查", () => {
    const old = emptyDraft("video");
    assert.match(mediaProblem(old, "video", "unknown"), /尚未核实/);
    assert.match(imageProposal(old, "video", "sd2.5", [ref], "last_frame").error, /请先添加首帧/);
    const first = imageProposal(old, "video", "sd2.5", [ref], "first_frame").draft;
    assert.match(imageProposal(first, "video", "sd2.5", [ref], "reference").error, /混用/);
    assert.equal(imageProposal(first, "video", "kling-3.0-turbo", [ref], "reference").error, "");
    assert.match(imageProposal(old, "video", "veo-3.1", [{ ...ref, type: "image/webp" }], "reference").error, /JPEG/);
    const veo = imageProposal(old, "video", "veo-3.1", [ref], "reference");
    assert.equal(veo.draft.seconds, 8);
    assert.ok(veo.labels.includes("时长改为 8 秒"));
    assert.match(imageProposal(first, "video", "kling-3.0-turbo", [{ ...ref, bytes: maxBytes }], "reference").error, /24 MB/);
    assert.match(imageProposal(old, "video", "sd2.5", [{ ...ref, missing: true }], "reference").error, /不可用/);
    assert.equal(compatibleParams({ ...old, audio: true }, "video", "sd2.0").draft.audio, false);
});

test("复用只选有记录且兼容的参数，保持令牌和原稿", () => {
    const old = { ...emptyDraft("video"), refs: [ref], prompt: "用户描述" };
    const next = reusableSettings(old, { kind: "video", id: "video:w", createdAt: 1, status: "成功", url: "", model: "other", size: "4:3", resolution: "4k", prompt: "旧描述", seconds: 40 }, "grok-imagine-video");
    assert.deepEqual(next.labels, ["画幅 4:3"]);
    assert.deepEqual(next.draft, { ...old, size: "4:3" });
});

test("跨页只传用途和 ID，单次消费且切换账号或同账号新会话后失效", () => {
    const scope = { session: { namespace: "local-guest", accountKey: "", revision: 1 }, active: () => true };
    const item = { kind: "asset", id: "asset:1", mode: "image", use: "reference" } as const;
    assert.equal(sendToStudio(scope, item), "/studio?mode=image&from=asset");
    assert.deepEqual(takeTransfer(scope, item.mode, item.kind), item);
    assert.equal(takeTransfer(scope, item.mode, item.kind), undefined);
    for (const change of [{ namespace: "local-user:1" }, { revision: 2 }]) {
        sendToStudio(scope, item);
        assert.equal(takeTransfer({ ...scope, session: { ...scope.session, ...change } }, item.mode, item.kind), undefined);
    }
});

test("冻结的本机引用去掉临时 URL，跨账号、其他批次、相同描述和重复子图不抢位置", () => {
    assert.equal(frozenInput(input), frozenInput({ ...input, refs: [{ ...ref, dataUrl: "", url: undefined }] }));
    assert.notEqual(frozenInput(input), frozenInput({ ...input, label: "图片创作 2" }));
    assert.notEqual(frozenInput(input), frozenInput({ ...input, refs: [{ ...ref, role: "first_frame" }] }));
    const task = (id: string, workId = "image:" + id + ":0"): StudioTask => ({ input, workId, attemptId: id, itemId: "studio:image", kind: "image", batchId: "b", accountKey: "mine", status: "success", createdAt: 1, quote: "", model: "test", label: "test", details: "" });
    const slots = batchSlots({ id: "b", attempts: ["1", "2", "3", "4"], mode: "image" }, [task("4", "image:1:0"), task("2"), task("1"), { ...task("3"), accountKey: "other" }, { ...task("3"), batchId: "newer" }], "mine");
    assert.deepEqual(slots.map(t => t?.workId), ["image:1:0", "image:2:0", undefined, undefined]);
});
