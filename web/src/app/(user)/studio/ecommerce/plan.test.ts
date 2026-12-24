import assert from "node:assert/strict";
import { test } from "node:test";
import { studioCapabilities } from "../capabilities";
import { submissionInputs } from "./batch-queue";
import { buildInputs, identityOf, newBatch, pairings, pending, problem, targets, type Attempt, type Batch, type Shot } from "./plan";

const model = "gpt-image-2";
const settings = { ...studioCapabilities("image", model), model, quality: "medium", channelId: "example" };
const shot = (role: string, id = role): Shot => ({ role, id, type: "image/png", name: id, dataUrl: "blob:" + id });
function goods() {
    const batch = newBatch("goods");
    batch.shots = [shot("product")];
    return batch;
}
const prepare = (batch: Batch) => buildInputs(batch, pending(targets(batch, [])), settings);

test("换装按衣服、模特、背景排序，背景可省略，替换模特只改变对应参考", () => {
    const batch = newBatch("fashion");
    batch.shots = [shot("garment")];
    assert.throws(() => prepare(batch), /模特/);
    batch.shots.unshift(shot("model"));
    assert.doesNotMatch(prepare(batch)[0].prompt, /图3/);
    batch.shots.unshift(shot("background"));
    batch.shots[1] = shot("model", "new");
    const [input] = prepare(batch);
    assert.deepEqual(input.refs.map((r) => r.id), ["garment", "new", "background"]);
    assert.match(input.prompt, /图3/);
    assert.match(input.prompt, /保留图2/);
});

test("通用商品无需模特，场景要求不污染白底图，细节图需实拍并保持多角度顺序", () => {
    const batch = goods();
    batch.scene = "日落海边";
    const [main, scene] = prepare(batch);
    assert.deepEqual(main.refs.map((r) => r.role), ["product"]);
    assert.doesNotMatch(main.prompt, /模特|日落海边/);
    assert.match(scene.prompt, /日落海边/);
    batch.lines[2].checked = true;
    assert.throws(() => prepare(batch), /实拍特写/);
    batch.shots.unshift(shot("detail", "a"), shot("detail", "b"));
    const [, , detail] = prepare(batch);
    assert.deepEqual(detail.refs.map((r) => r.id), ["product", "a", "b"]);
    assert.match(detail.prompt, /不臆造/);
});

test("试一张与补缺共用稳定编号，忽略已完成、未勾选或未决项，允许明确失败后重试", () => {
    const batch = goods();
    batch.lines[0].count = 2;
    batch.lines[0].prompt = "自然侧光";
    batch.lines[0].size = "2:3";
    const first = prepare(batch);
    assert.equal(first.length, 3);
    assert.equal(first[0].size, "2:3");
    assert.match(first[0].prompt, /自然侧光/);
    assert.equal(new Set(first.map((t) => t.targetId)).size, 3);
    const trial = buildInputs(batch, pending(targets(batch, [])).slice(0, 1), settings);
    assert.deepEqual(trial, first.slice(0, 1));
    const success = { input: trial[0], status: "success", createdAt: 1, workId: "work" };
    for (const status of ["running", "queued", "paused", "submitting", "uncertain", "unsaved"]) {
        const items = targets(batch, [success, { input: first[1], status, createdAt: 2 }, { input: first[2], status: "failed", createdAt: 3 }]);
        assert.deepEqual(pending(items).map((t) => t.id), [first[2].targetId]);
        assert.throws(() => buildInputs(batch, [items[1]], settings), /任务/);
    }
    batch.lines[1].checked = false;
    batch.locked[first[0].targetId!] = "work";
    assert.deepEqual(prepare(batch), [first[1]]);
});

test("同一目标较新的失败不能掩盖未决请求，已归档和锁版永不自动补发", () => {
    const batch = goods();
    const [first, second] = prepare(batch);
    for (const status of ["running", "queued", "paused", "submitting", "uncertain", "unsaved"]) {
        const jobs = [{ input: first, createdAt: 1, status }, { input: first, createdAt: 2, status: "failed" }];
        const current = targets(batch, jobs);
        assert.deepEqual(pending(current).map(item => item.id), [second.targetId]);
        assert.throws(() => buildInputs(batch, [current[0]], settings), /任务/);
    }
    batch.locked[second.targetId!] = "locked";
    assert.deepEqual(prepare(batch).map(item => item.targetId), [first.targetId]);
    batch.shots = [shot("product", "replacement")];
    const changed = targets(batch, [{ input: first, status: "failed", createdAt: 3 }]);
    assert.ok(changed.some(item => item.archived && item.id === first.targetId));
    assert.ok(!pending(changed).some(item => item.id === first.targetId));
});

test("单项重做保留历史版本，按创建时间排序去重，锁定后不能重复提交", () => {
    const batch = goods();
    const [input] = prepare(batch);
    const id = input.targetId!;
    batch.versions[id] = ["old", "older"];
    const tasks: Attempt[] = [{ input, status: "success", createdAt: 1, workId: "old" }, { input, status: "success", createdAt: 2, workId: "new" }];
    const [result] = targets(batch, tasks);
    assert.deepEqual(result.versions, ["new", "old", "older"]);
    const redo = buildInputs(batch, [result], settings);
    assert.equal(redo.length, 1);
    assert.equal(redo[0].targetId, id);
    assert.equal(redo[0].parentId, "new");
    batch.locked[id] = "old";
    assert.throws(() => buildInputs(batch, [targets(batch, tasks)[0]], settings), /解锁/);
    assert.equal(targets(goods(), tasks)[0].versions.length, 0);
});

test("模特身份锁定默认开启，跨服装与镜头共享同一锚点，强度与关闭开关生效", () => {
    const batch = newBatch("fashion");
    batch.shots = [shot("garment", "a"), shot("garment", "b"), shot("model", "m1"), shot("model", "m2")];
    batch.pairs = pairings(batch).all.map((p) => p.key);
    assert.equal(batch.identityLock, true);
    assert.equal(batch.identityStrength, "strict");
    const inputs = prepare(batch);
    assert.equal(inputs.length, 12);
    for (const input of inputs) {
        assert.match(input.prompt, /【模特身份锁定】图2（模特主图）是该模特在本次全部服装与全部镜头中唯一的身份锚点/);
        assert.match(input.prompt, /严格复刻图2的脸型、五官比例、发型、肤色与身形/);
        assert.match(input.prompt, /不同服装、场景或镜头都不得更换模特身份，禁止混入其他模特的脸部或身体特征/);
    }
    const clause = (prompt: string) => prompt.split("\n").find((line) => line.startsWith("【模特身份锁定】"));
    const sameModel = inputs.filter((input) => input.refs[1].id === "m1");
    assert.equal(sameModel.length, 6);
    // 同一模特跨不同服装、不同镜头追加的身份约束句完全一致，都指向该模特自己的主图图2。
    assert.equal(new Set(sameModel.map((input) => clause(input.prompt))).size, 1);
    assert.match(sameModel[0].prompt, /图2/);
    batch.identityStrength = "balanced";
    assert.match(prepare(batch)[0].prompt, /只允许光影与妆容带来的自然差异/);
    batch.identityStrength = "loose";
    assert.match(prepare(batch)[0].prompt, /表情、妆造与姿态可自由发挥/);
    batch.identityLock = false;
    assert.doesNotMatch(prepare(batch)[0].prompt, /【模特身份锁定】/);
    assert.match(prepare(batch)[0].prompt, /保留图2/);
    // 旧数据没有一致性字段时默认锁定；通用商品套图不追加模特身份约束。
    const legacy = { ...batch } as Batch;
    delete legacy.identityLock;
    delete legacy.identityStrength;
    assert.deepEqual(identityOf(legacy), { locked: true, strength: "strict" });
    assert.match(buildInputs(legacy, pending(targets(legacy, [])), settings)[0].prompt, /【模特身份锁定】/);
    assert.doesNotMatch(prepare(goods())[0].prompt, /模特身份/);
});

test("拒绝失效图片、模型不支持的参考图数量、画质和空白模板", () => {
    const batch = goods();
    const items = pending(targets(batch, []));
    assert.match(problem(batch, items, { ...settings, maxRefs: 0 }), /最多支持/);
    assert.match(problem(batch, items, { ...settings, qualities: [] }), /画质/);
    assert.match(problem(batch, items, { ...settings, sizes: [] }), /比例/);
    batch.lines[0].prompt = " ";
    assert.throws(() => prepare(batch), /提示词/);
    batch.shots[0].dataUrl = "";
    assert.throws(() => prepare(batch), /参考图已失效/);
});

test("两款三人默认一组，全选后可指定任意镜头试样，成功后只补齐另外 17 张", () => {
    const batch = newBatch("fashion");
    batch.shots = [shot("garment", "a"), shot("garment", "b"), ...["1", "2", "3"].map((id) => shot("model", id))];
    assert.equal(pairings(batch).chosen.length, 1);
    assert.equal(prepare(batch).length, 3);
    batch.pairs = pairings(batch).all.map((p) => p.key);
    const all = pending(targets(batch, []));
    assert.equal(all.length, 18);
    const [trial] = submissionInputs(batch, [all[13]], settings, true);
    assert.equal(trial.targetId, all[13].id);
    assert.match(trial.label, /试样.*b × 2.*半身展示/);
    const success = { input: trial, status: "success", createdAt: 1, workId: "trial" };
    const rest = submissionInputs(batch, pending(targets(batch, [success])), settings);
    assert.equal(rest.length, 17);
    assert.ok(rest.every((item) => item.targetId !== trial.targetId && item.label.includes("补齐清单")));
});

test("按目标标识区分失败和停止，已有旧版的失败项不自动补齐，主动重做不标为补齐重试", () => {
    const batch = goods();
    batch.lines[0].count = 3;
    const [failed, stopped, prior] = prepare(batch);
    batch.versions[prior.targetId!] = ["old"];
    const items = targets(batch, [
        { input: stopped, status: "stopped", createdAt: 1 },
        { input: prior, status: "failed", createdAt: 2 },
        { input: failed, status: "failed", createdAt: 3 },
    ]);
    const result = submissionInputs(batch, pending(items).reverse(), settings);
    assert.equal(result.length, 3);
    assert.match(result.find((i) => i.targetId === failed.targetId)!.label, /失败后重试/);
    assert.match(result.find((i) => i.targetId === stopped.targetId)!.label, /停止后重提/);
    assert.doesNotMatch(result[0].label, /失败后重试|停止后重提/);
    assert.ok(!result.some((i) => i.targetId === prior.targetId));
    const [redo] = submissionInputs(batch, [items[2]], settings);
    assert.match(redo.label, /重做/);
    assert.doesNotMatch(redo.label, /失败后重试/);
});
