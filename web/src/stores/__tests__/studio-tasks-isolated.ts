// 独立进程检查：bun run src/stores/__tests__/studio-tasks-isolated.ts
// 替换付费网关与 IndexedDB 边界；文件名不匹配 *.test.*，避免模块 mock 污染其他测试。
import assert from "node:assert/strict";
// @ts-ignore Bun test runtime
import { mock } from "bun:test";
import { useConfigStore } from "@/stores/use-config-store";
import type { ExecutionContext, StudioInput, StudioTask } from "@/stores/studio-types";

const rows = new Map<string, StudioTask>();
let calls = 0;
let priceModel = "image-fixed";
let failEnqueue = false;
const token = { id: 1, name: "测试令牌", group: "default" };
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
            if (failEnqueue) throw new Error("本地存储不可用");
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
const executions: (string | undefined)[] = [];
mock.module("@/app/(user)/studio/engine", () => ({
    executeStudio: async (_input: StudioInput, ctx: ExecutionContext) => {
        executions.push(ctx.remoteId);
        return "image:" + ctx.attemptId + ":1";
    },
}));
mock.module("@/services/api/studio-pricing", () => ({ fetchStudioPrices: async () => ({
    pricing: { group_ratio: { default: 1 }, data: [{ model_name: priceModel, enable_groups: ["default"], quota_type: 1, billing_mode: "tiered_expr", billing_expr: 'tier("a",u("image_count")*0.1)', billing_usage_schema: { image_count: { unit: "count" } } }] },
    status: { quota_display_type: "USD" },
}) }));
mock.module("@/services/api/gateway", () => ({
    fetchGatewayConfig: async () => ({ embedded: true, usable: true, authenticated: true, userId: "owner", tokenId: 1, tokens: [token], baseUrl: "/canvas/api/relay", locked: false, reason: "ok" }),
    fetchGatewayModels: async () => [{ id: "image-fixed", supportedEndpointTypes: [] }],
}));
const config = useConfigStore.getState().config;
useConfigStore.setState({
    config: { ...config, model: "image-fixed", imageModel: "image-fixed", imageChannelId: "gateway:1" },
    gateway: { embedded: true, locked: false, authenticated: true, usable: true, reason: "ok", userId: "owner", tokenId: 1, tokens: [token], baseUrl: "/canvas/api/relay" },
    gatewayCatalogs: { 1: { status: "ready", models: [{ id: "image-fixed", supportedEndpointTypes: [] }] } },
});
const user = await import("@/stores/use-user-store");
const tasksStore = await import("@/stores/studio-tasks");
user.useUserStore.getState().setGatewaySession("owner");
let unbind: (() => void) | undefined;
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
async function ready() {
    unbind = tasksStore.bindStudioTasks();
    for (let i = 0; i < 20 && !tasksStore.useStudioTasks.getState().ready; i++) await tick();
    assert.equal(tasksStore.useStudioTasks.getState().ready, true);
}
async function cleanup() {
    unbind?.(); unbind = undefined; rows.clear(); calls = 0; priceModel = "image-fixed"; failEnqueue = false;
    tasksStore.useStudioTasks.setState({ tasks: [], review: undefined, error: "", open: false, ready: false });
}
const plan = (name = "生成图") => ({ label: name, kind: "image" as const, model: "image-fixed", details: "一只白色杯子", channelId: "gateway:1", run: async (report: (id: string) => Promise<void>) => { calls++; await report("remote-1"); return "work-1"; } });
async function waitReview() { for (let i = 0; i < 10 && !tasksStore.useStudioTasks.getState().review; i++) await tick(); return tasksStore.useStudioTasks.getState().review!; }

await ready();
const pending = tasksStore.confirmMedia([plan()]);
const review = await waitReview();
assert.ok(review); assert.equal(calls, 0); assert.equal(rows.size, 0);
review.answer(true); review.answer(true);
assert.equal(await pending, true);
for (let i = 0; i < 20 && [...rows.values()][0]?.status !== "success"; i++) await tick();
const task = [...rows.values()][0];
assert.equal(calls, 1); assert.equal(task.status, "success"); assert.equal(task.workId, "work-1"); assert.equal(task.remoteId, "remote-1"); assert.equal(task.tokenId, 1); assert.equal(task.quote.includes("$0.1"), true);
assert.equal(tasksStore.useStudioTasks.getState().tasks[0].workId, "work-1");

await cleanup(); await ready(); priceModel = "missing";
const pendingUnknown = tasksStore.confirmMedia([plan()]);
const unknownReview = await waitReview();
unknownReview.answer(true, false); await tick();
assert.ok(tasksStore.useStudioTasks.getState().review); assert.equal(calls, 0);
failEnqueue = true; unknownReview.answer(true, true);
assert.equal(await pendingUnknown, false); assert.equal(calls, 0); assert.match(tasksStore.useStudioTasks.getState().error, /本地存储不可用/); assert.equal(tasksStore.useStudioTasks.getState().review, undefined);

await cleanup(); await ready();
assert.equal(await tasksStore.confirmMedia(Array.from({ length: 13 }, (_, i) => plan("项" + i))), false);
assert.match(tasksStore.useStudioTasks.getState().error, /12/);
const cancelled = tasksStore.confirmMedia([plan()]);
(await waitReview()).answer(false);
assert.equal(await cancelled, false); assert.equal(calls, 0); assert.equal(rows.size, 0);
assert.equal(await tasksStore.confirmMedia([{ ...plan(), model: "not-in-catalog" }]), false);
assert.match(tasksStore.useStudioTasks.getState().error, /不可用/);
await cleanup();
console.log("PASS 共享确认 3 组场景：零提交、一次授权、未知价格/失败不入队、目录限制");

const { enqueue, claimAttempt, readTasks, updateAttempt, leaseMs } = await import("@/stores/studio-ledger");
const account = "gateway:owner";
function shop(attemptId: string, targetId = "old:full:0", parentId?: string): StudioTask {
    const input: StudioInput = { source: "ecommerce", targetId, parentId, kind: "image", label: "试样", model: "image-fixed", channelId: "gateway:1", size: "1:1", quality: "medium", prompt: "商品", refs: [] };
    return { input, accountKey: account, batchId: attemptId, itemId: targetId, attemptId, status: "queued", createdAt: 1, label: input.label, model: input.model, kind: input.kind, quote: "", details: "" };
}
const original = shop("a");
const other = { ...shop("b"), accountKey: "gateway:other" };
const overlap = await Promise.allSettled([enqueue([original]), enqueue([shop("free", "another"), shop("duplicate")])]);
assert.deepEqual(overlap.map((item) => item.status), ["fulfilled", "rejected"]);
assert.deepEqual([...rows.keys()], ["a"]);
await assert.rejects(enqueue([shop("x", "new"), shop("y", "new")]), /重复/);
await enqueue([other]);
for (const status of ["queued", "submitting", "running", "paused", "unsaved", "uncertain"] as const) {
    await updateAttempt(original, () => ({ status }));
    await assert.rejects(enqueue([shop("repeat")]), /未完成/);
}
await updateAttempt(original, () => ({ status: "success", workId: "old-work" }));
await assert.rejects(enqueue([shop("repeat")]), /重做/);
await assert.rejects(enqueue([shop("repeat", undefined, "different-work")]), /重做/);
const seen = await readTasks(account);
const redo = shop("redo", undefined, "old-work");
await enqueue([redo], seen);
await updateAttempt(redo, () => ({ status: "success", workId: "new-work" }));
const fromOld = shop("from-old", undefined, "old-work");
await assert.rejects(enqueue([fromOld], seen), /重新确认/);
await enqueue([fromOld], await readTasks(account));
await updateAttempt(fromOld, () => ({ status: "failed" }));
await assert.rejects(enqueue([shop("repeat")]), /重做/);
await enqueue([shop("retry", undefined, "old-work")]);
const failed = shop("failed", "fresh");
await enqueue([failed]);
await updateAttempt(failed, () => ({ status: "failed", remoteId: "failed-remote" }));
await enqueue([shop("again", "fresh")]);
await enqueue(["studio1", "studio2"].map((id) => ({ ...shop(id), input: { ...original.input!, source: "studio" } })));
console.log("PASS 跨标签整批防重、账号隔离、失败重试、历史版本重做、过期快照与普通创作台");

await cleanup();
const jobs = [shop("one", "one"), shop("two", "two"), shop("three", "three")];
await enqueue(jobs);
await enqueue([other]);
const claims = await Promise.all(jobs.map((item) => claimAttempt(item, "tab:" + item.attemptId, false, 1)));
assert.equal(claims.filter((item) => item && item !== "busy").length, 2);
assert.equal(claims[2], "busy");
assert.equal(await claimAttempt(jobs[0], "again", false, 1), null);
assert.equal(rows.get("three")?.status, "queued");
assert.ok(await claimAttempt(other, "other", false, 1) instanceof Object);
assert.ok(await claimAttempt(jobs[2], "tab:three", false, leaseMs + 2) instanceof Object);

await cleanup();
await enqueue([
    original,
    { ...shop("lost", "lost"), status: "submitting" },
    { ...shop("blank", "blank"), status: "running", remoteId: "  " },
    { ...shop("legacy", "legacy"), status: "submitting", remoteId: "legacy-query" },
    { ...shop("remote", "remote"), status: "running", remoteId: "query-only" },
]);
await ready();
await tick();
assert.equal(rows.get("lost")?.status, "uncertain");
assert.equal(rows.get("blank")?.status, "uncertain");
assert.equal(rows.get("blank")?.remoteId, undefined);
assert.equal(rows.get("a")?.status, "queued");
assert.deepEqual([...executions].sort(), ["legacy-query", "query-only"]);
const waiting = tasksStore.submitStudio([shop("review", "remote", "image:remote:1").input!]);
const stale = await waitReview();
const concurrent = shop("concurrent", "remote", "image:remote:1");
await enqueue([concurrent]);
await updateAttempt(concurrent, () => ({ status: "success", workId: "concurrent-work" }));
tasksStore.useStudioTasks.setState({ tasks: await readTasks(account) });
stale.answer(true);
assert.equal(await waiting, false);
assert.match(tasksStore.useStudioTasks.getState().error, /重新确认/);
assert.deepEqual([...executions].sort(), ["legacy-query", "query-only"]);
console.log("PASS 跨批次事务认领、租约到期、恢复仅查询、确认期间其他标签完成重做");

const held = new Set<string>();
const locks = { request: async (name: string, _opts: unknown, run: (lock: object | null) => unknown) => {
    if (held.has(name)) return run(null);
    held.add(name);
    try { return await run({}); } finally { held.delete(name); }
} };
for (const manager of [undefined, locks]) {
    await cleanup(); await ready();
    Object.defineProperty(navigator, "locks", { configurable: true, value: manager });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const slow = { ...plan(), run: async () => { calls++; await gate; } };
    for (const batch of [[slow, slow], [slow, slow]]) {
        const pending = tasksStore.confirmMedia(batch);
        (await waitReview()).answer(true);
        assert.equal(await pending, true);
    }
    await tick();
    assert.equal(calls, 2);
    assert.equal([...rows.values()].filter((row) => row.status === "queued").length, 2);
    release();
    for (let i = 0; i < 60 && calls !== 4; i++) await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(calls, 4);
    assert.ok([...rows.values()].every((row) => row.status === "success"));
    assert.equal(held.size, 0);
}
await cleanup();
console.log("PASS 有无 Web Locks 下画布重叠批次均限制并发 2，释放后继续派发");

await ready();
held.add("studio:slot:" + account + ":0");
held.add("studio:slot:" + account + ":1");
const blocked = tasksStore.confirmMedia([plan()]);
(await waitReview()).answer(true);
assert.equal(await blocked, true);
await tick();
assert.equal(calls, 0);
unbind?.();
user.useUserStore.getState().setGatewaySession("other");
await ready();
assert.deepEqual(tasksStore.useStudioTasks.getState().tasks, []);
held.clear();
await new Promise((resolve) => setTimeout(resolve, 1100));
assert.equal(calls, 0);
assert.equal((await readTasks(account))[0].status, "queued");
await cleanup();
console.log("PASS 换号后旧会话不再派发，其他账号看不到旧任务");
process.exit(0);
