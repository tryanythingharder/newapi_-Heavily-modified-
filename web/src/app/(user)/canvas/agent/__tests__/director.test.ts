import assert from "node:assert/strict";
import { test } from "node:test";
import { CanvasNodeType as Kind, type CanvasConnection, type CanvasNodeData } from "../../types";
import { applyDraft, beforeGeneration, changedNodes, createDraft, dependencyInputs, editDraft, recordResult, restoreVersion, shotTarget, storyboard } from "../director";

const node = (id: string, type: CanvasNodeData["type"], title: string, metadata: CanvasNodeData["metadata"] = {}): CanvasNodeData => ({ id, type, title, position: { x: 0, y: 0 }, width: 320, height: 200, metadata });
const shot = (order: number, type = Kind.Image, metadata: CanvasNodeData["metadata"] = {}) => node("shot-" + order, type, "第" + order + "镜 · 画面", { shotOrder: order, prompt: "镜头" + order, content: type === Kind.Image ? "image-" + order : "script", status: "success", ...metadata });
const connect = (from: string, to: string, role?: CanvasConnection["role"]): CanvasConnection => ({ id: from + ":" + to, fromNodeId: from, toNodeId: to, role });

test("只改第二镜命中稳定节点，不改其他镜头和第三镜已用的版本", () => {
    const [one, two, three] = [shot(1), shot(2), shot(3)];
    const base = { nodes: [one, two, three], connections: [] };
    assert.equal(shotTarget("只改第二镜，把5秒改成7秒", base.nodes), two.id);
    assert.throws(() => shotTarget("只改第二镜", [...base.nodes, shot(2, Kind.Image, { shotOrder: 2 })]), /多个候选|选择具体镜头/);
    const draft = storyboard(base, "只改第二镜，把5秒改成7秒", 3, [one.id], { x: 600, y: 300 }, false);
    assert.equal(draft.targetId, two.id);
    assert.deepEqual(changedNodes(draft).map((n) => n.id), [two.id]);
    const next = applyDraft(draft, base);
    assert.strictEqual(next.nodes[0], one);
    assert.strictEqual(next.nodes[2], three);
    assert.match(next.nodes[1].metadata!.prompt!, /7秒/);
    assert.deepEqual(next.connections, []);
});

test("三镜草案包含真实引用连线，12 镜上限与未就绪上游阻止提交", () => {
    const ref = node("ref", Kind.Image, "商品原图", { content: "data:image/png;base64,AA==", status: "success" });
    const base = { nodes: [ref], connections: [] };
    const draft = storyboard(base, "雨夜街头，女孩捡到信封。她停下脚步。她打开信封。", 3, [ref.id], { x: 600, y: 300 }, true);
    assert.equal(changedNodes(draft).length, 7);
    assert.equal(draft.connections.length, 10);
    assert.throws(() => storyboard(base, "x", 13, [ref.id], { x: 600, y: 300 }, false), /1–12/);
    const next = applyDraft(draft, base);
    const firstImage = next.nodes.find((n) => n.type === Kind.Image && n.title.startsWith("第1镜"))!;
    const firstVideo = next.nodes.find((n) => n.type === Kind.Video && n.title.startsWith("第1镜"))!;
    assert.deepEqual(dependencyInputs(next, firstImage, "image", firstImage.metadata!.prompt!).map((n) => n.id), next.connections.filter((e) => e.toNodeId === firstImage.id).map((e) => e.fromNodeId));
    assert.throws(() => dependencyInputs(next, firstVideo, "video", firstVideo.metadata!.prompt!), /尚未就绪/);
    firstImage.metadata = { ...firstImage.metadata, status: "success", content: "data:image/png;base64,AA==" };
    assert.ok(dependencyInputs(next, firstVideo, "video", firstVideo.metadata!.prompt!).some((n) => n.id === firstImage.id));
    firstImage.metadata = { ...firstImage.metadata, directorPick: "pending" };
    assert.throws(() => dependencyInputs(next, firstVideo, "video", firstVideo.metadata!.prompt!), /请先选定/);
    assert.throws(() => dependencyInputs(next, shot(4), "video", "参考图片1不存在"), /尚未就绪|不存在|缺少/);
});

test("过期草案不会覆盖画布新修改，局部草案不能带入其他节点修改", () => {
    const two = shot(2);
    const base = { nodes: [two], connections: [] };
    const draft = storyboard(base, "只改第二镜，换成近景", 3, [], { x: 0, y: 0 }, false);
    const live = { nodes: [{ ...two, position: { x: 80, y: 0 } }], connections: [] };
    assert.throws(() => applyDraft(draft, live), /目标已变化/);
    const altered = editDraft(draft, two.id, { prompt: "近景" });
    altered.connections = [...altered.connections, connect("extra", two.id)];
    assert.throws(() => applyDraft(altered, base), /只能影响目标镜头/);
});

test("仅成功生成追加结果版本，可恢复旧版和分离副本，失败不覆盖", () => {
    const image = shot(2, Kind.Image, { prompt: "旧提示词", model: "m", content: "image-old", storageKey: "image:old", directorCurrent: "v0" });
    const prepared = beforeGeneration(image);
    assert.equal(prepared.directorPrevious?.id, "v0");
    assert.deepEqual(recordResult({ ...prepared, status: "error", content: "bad" }, "v1").directorVersions, undefined);
    const updated = { ...image, metadata: recordResult({ ...prepared, status: "success", content: "image-new", storageKey: "image:new", prompt: "新提示词" }, "v1") };
    assert.equal(updated.metadata?.directorCurrent, "v1");
    assert.equal(updated.metadata?.directorVersions?.length, 2);
    const restored = restoreVersion(updated, "v0", false);
    assert.equal(restored.id, image.id);
    assert.equal(restored.metadata?.content, "image-old");
    assert.equal(restored.metadata?.directorPrevious, undefined);
    const copy = restoreVersion(updated, "v0", true);
    assert.notEqual(copy.id, image.id);
    assert.equal(copy.metadata?.content, "image-old");
    assert.equal(copy.metadata?.directorVersions?.length, 1);
});
