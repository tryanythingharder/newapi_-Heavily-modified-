import { useUserStore } from "./use-user-store";
import type { StudioTask } from "./studio-types";

/** Standalone accountKey 可能是凭据，不能原样写入任务库；独立游客与本地账号分开。 */
export function studioNamespace() {
    const user = useUserStore.getState();
    if (user.runtimeMode === "embedded" && user.gatewayUserId) return user.accountSessionKey();
    if (user.runtimeMode === "standalone" && !user.token) return "local-guest";
    if (user.runtimeMode === "standalone" && user.user?.id) return "local-user:" + user.user.id;
    throw new Error("等待账户就绪");
}

type Row = StudioTask & { owner?: string; leaseUntil?: number };
const table = "attempts";
let opening: Promise<IDBDatabase> | undefined;
function database() {
    if (!opening) opening = new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("studio-task-ledger", 1);
        request.onupgradeneeded = () => request.result.createObjectStore(table, { keyPath: "attemptId" }).createIndex("account", "accountKey");
        request.onerror = () => { opening = undefined; reject(request.error); };
        request.onsuccess = () => {
            request.result.onversionchange = () => { request.result.close(); opening = undefined; };
            resolve(request.result);
        };
    });
    return opening;
}

// A batch is durable before dispatch. An interrupted write cannot leave a partial queue.
async function transact<T>(mode: IDBTransactionMode, start: (store: IDBObjectStore, finish: (result: T) => void, abort: (error: Error) => void) => void) {
    const db = await database();
    return new Promise<T>((resolve, reject) => {
        const tx = db.transaction(table, mode);
        let result: T;
        tx.onabort = () => reject(tx.error || new Error("任务保存失败"));
        tx.oncomplete = () => resolve(result);
        try { start(tx.objectStore(table), (value) => { result = value; }, (error) => { tx.abort(); reject(error); }); }
        catch (error) { tx.abort(); reject(error); }
    });
}

function shopTarget(task: StudioTask) {
    return task.input?.source === "ecommerce" ? task.input.targetId || task.itemId : undefined;
}

// 同一目标可从任一历史成功版本重做。确认期间即使另一标签已做完，也必须重新确认。
export function enqueue(tasks: StudioTask[], snapshot?: StudioTask[]) {
    return transact<void>("readwrite", (store, _finish, abort) => {
        const add = () => { for (const task of tasks) store.add(task); };
        const targets = tasks.filter((task) => task.input?.source === "ecommerce");
        if (!targets.length) return add();
        const account = targets[0].accountKey;
        const ids = new Set<string>();
        for (const task of targets) {
            const id = task.input?.targetId;
            if (!id?.trim() || task.accountKey !== account || ids.has(id)) return abort(new Error("电商清单目标无效或重复，请重新选择"));
            ids.add(id);
        }
        const request = store.index("account").getAll(account);
        request.onsuccess = () => {
            const rows: Row[] = request.result;
            for (const task of targets) {
                const matches = (row: Row) => row.accountKey === account && shopTarget(row) === task.input!.targetId;
                const history = rows.filter(matches);
                if (history.some((row) => !["success", "failed", "stopped"].includes(row.status))) {
                    return abort(new Error("清单中已有任务未完成，请先查看任务状态，避免重复付费"));
                }
                if (snapshot) {
                    const seen = new Map(snapshot.filter(matches).map((old) => [old.attemptId, old]));
                    const changed = history.some((row) => {
                        const old = seen.get(row.attemptId);
                        return !old || old.status !== row.status || old.workId !== row.workId;
                    });
                    if (changed || seen.size !== history.length) return abort(new Error("清单中的任务记录已变化，请刷新后重新确认"));
                }
                const results = history.filter((row) => row.status === "success");
                if (results.length && !results.some((row) => row.workId && row.workId === task.input!.parentId)) {
                    return abort(new Error("清单中已有成功作品，请从对应作品明确选择重做"));
                }
            }
            add();
        };
    });
}

export function readTasks(accountKey: string) {
    return transact<Row[]>("readonly", (store, finish) => {
        const request = store.index("account").getAll(accountKey);
        request.onsuccess = () => finish(request.result);
    });
}

export function updateAttempt(task: StudioTask, change: (row: Row) => Partial<Row> | null) {
    return transact<Row | null>("readwrite", (store, finish) => {
        const request = store.get(task.attemptId);
        request.onsuccess = () => {
            const row: Row | undefined = request.result;
            if (!row || row.accountKey !== task.accountKey) return finish(null);
            const patch = change(row);
            if (!patch) return finish(null);
            const next = { ...row, ...patch };
            store.put(next);
            finish(next);
        };
    });
}

export const leaseMs = 45_000;
export const accountLimit = 2;
export function claimAttempt(task: StudioTask, owner: string, queryOnly: boolean, now = Date.now()) {
    // 认领和计数共用事务，兼容无 Web Locks 的环境及仍有租约的旧版任务。
    return transact<Row | null | "busy">("readwrite", (store, finish) => {
        const request = store.index("account").getAll(task.accountKey);
        request.onsuccess = () => {
            const rows: Row[] = request.result;
            const row = rows.find((item) => item.attemptId === task.attemptId);
            if (!row || (row.leaseUntil || 0) > now) return finish(null);
            if (queryOnly) {
                if (!row.input || !row.remoteId?.trim() || !["submitting", "running", "paused", "unsaved", "uncertain"].includes(row.status)) return finish(null);
            } else if (row.status !== "queued" || row.remoteId) return finish(null);
            const active = rows.filter((item) => (item.status === "submitting" || item.status === "running") && (item.leaseUntil || 0) > now);
            if (active.length >= accountLimit) return finish("busy");
            const claimed: Row = { ...row, owner, leaseUntil: now + leaseMs, status: queryOnly ? "running" : "submitting", error: undefined };
            store.put(claimed);
            finish(claimed);
        };
    });
}

export async function runLimited<T>(items: T[], run: (item: T) => Promise<void>, limit = accountLimit) {
    let next = 0;
    async function worker() {
        while (next < items.length) await run(items[next++]);
    }
    await Promise.all(Array.from({ length: Math.min(items.length, limit) }, worker));
}
