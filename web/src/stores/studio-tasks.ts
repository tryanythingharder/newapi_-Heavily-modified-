"use client";

import { nanoid } from "nanoid";
import { create } from "zustand";
import { studioQuote, summarizeQuotes, type StudioQuote } from "@/app/(user)/studio/price-estimate";
import { gatewayTokenId } from "@/lib/gateway-models";
import { fetchGatewayConfig, fetchGatewayModels, type GatewayTokenOption } from "@/services/api/gateway";
import { fetchStudioPrices } from "@/services/api/studio-pricing";
import { useConfigStore } from "./use-config-store";
import { captureAccountSession, isAccountSessionCurrent, useUserStore, type AccountSession } from "./use-user-store";
import { accountLimit, claimAttempt, enqueue, leaseMs, readTasks, runLimited, studioNamespace, updateAttempt } from "./studio-ledger";
import type { ExecutionContext, MediaPlan, StudioInput, StudioTask } from "./studio-types";

type Request = Omit<MediaPlan, "run"> & { input?: StudioInput; run?: MediaPlan["run"] };
type Review = {
    id: string;
    items: Request[];
    quotes: StudioQuote[];
    account: string;
    tokens: (GatewayTokenOption | null)[];
    busy: boolean;
    answer: (yes: boolean, acknowledged?: boolean) => void;
};
type State = { tasks: StudioTask[]; review?: Review; open: boolean; error: string; ready: boolean };
export const useStudioTasks = create<State>(() => ({ tasks: [], open: false, error: "", ready: false }));
const { getState, setState } = useStudioTasks;
const saves = new Map<string, () => Promise<string>>();
let current: AccountSession | null = null;
let preparing: AccountSession | null = null;
const message = (error: unknown) => error instanceof Error ? error.message : "任务状态暂不可用";
const live = (session: AccountSession) => session === current && isAccountSessionCurrent(session);

function present(task: StudioTask) {
    setState((s) => ({ tasks: [task, ...s.tasks.filter((t) => t.attemptId !== task.attemptId)].sort((a,b) => b.createdAt - a.createdAt) }));
}

function tokenFor(item: Request) {
    const state = useConfigStore.getState();
    const id = gatewayTokenId(item.channelId);
    const token = state.gateway?.tokens.find((t) => t.id === id);
    if (useUserStore.getState().runtimeMode === "embedded") {
        const catalog = id && state.gatewayCatalogs[id];
        if (!token || !catalog || catalog.status !== "ready" || !catalog.models.some((model) => model.id === item.model)) throw new Error("令牌或模型不可用，请重新选择");
    }
    return token;
}

async function prices(items: Request[], verify: boolean) {
    const tokens = items.map(tokenFor);
    const embedded = useUserStore.getState().runtimeMode === "embedded";
    if (embedded && verify) {
        for (const id of new Set(tokens.map((token) => token!.id))) {
            const gateway = await fetchGatewayConfig(id);
            const user = useUserStore.getState();
            const token = gateway.tokens.find((t) => t.id === id);
            if (!gateway.embedded || !gateway.usable || !gateway.authenticated || !token || gateway.userId !== user.gatewayUserId || gateway.tokenId !== id || token.group !== tokens.find((t) => t?.id === id)?.group) throw new Error("账户或令牌分组已改变，请刷新后重新确认");
            const models = await fetchGatewayModels(gateway.baseUrl, id);
            if (items.some((item,i) => tokens[i]?.id === id && !models.some((model) => model.id === item.model))) throw new Error("模型权限已改变，请刷新后重新选择");
        }
    }
    const data = embedded ? await fetchStudioPrices(AbortSignal.timeout(10000)).catch(() => null) : null;
    const quotes = items.map((item, i): StudioQuote => {
        const token = tokens[i];
        if (!token || !data || item.kind === "audio") return { text: embedded ? "暂无公开价格，按主站用量结算" : "按已配置渠道实际用量结算" };
        return studioQuote({ model: item.model, kind: item.kind, seconds: item.seconds, resolution: item.resolution, count: 1 }, token.group, data.pricing, data.status);
    });
    return { quotes, tokens: tokens.map((token) => token ? { id: token.id, name: token.name, group: token.group } : null) };
}

async function execute(task: StudioTask, session: AccountSession, run?: MediaPlan["run"], queryOnly = false) {
    const owner = nanoid();
    const work = async () => {
        if (!live(session)) return;
        const claimed = await claimAttempt(task, owner, queryOnly);
        if (claimed === "busy") return "busy";
        if (!claimed || !live(session)) return;
        present(claimed);
        let owned = true;
        let remoteId = claimed.remoteId;
        const active = () => owned && live(session);
        const patch = async (values: Partial<StudioTask>, release = false) => {
            const next = await updateAttempt(task, (row) => row.owner === owner ? { ...values, owner: release ? undefined : owner, leaseUntil: release ? 0 : Date.now() + leaseMs } : null);
            if (!next) owned = false;
            if (next && active()) present(next);
        };
        const timer = setInterval(() => {
            if (active()) void patch({}).catch(() => { owned = false; });
        }, leaseMs / 3);
        const ctx: ExecutionContext = {
            accountKey: session.accountKey || studioNamespace(), attemptId: task.attemptId, batchId: task.batchId, active, remoteId,
            report: async (id) => {
                if (!id.trim() || (remoteId && remoteId !== id)) throw new Error("任务编号异常，请核实");
                remoteId = id;
                await patch({ status: "running", remoteId });
            },
            progress: (progress) => { if (active()) present({ ...claimed, status: "running", remoteId, progress }); },
            retain: (save) => { if (active()) saves.set(task.attemptId, save); },
        };
        try {
            let workId: string | void;
            if (run) workId = await run(ctx.report);
            else if (claimed.input) {
                const { executeStudio } = await import("@/app/(user)/studio/engine");
                if (!active()) return;
                workId = await executeStudio(claimed.input, ctx);
            } else throw new Error("请回到原画布检查节点状态");
            await patch({ status: "success", workId: workId || undefined, progress: 100 }, true);
            saves.delete(task.attemptId);
        } catch (error) {
            let status: StudioTask["status"] = remoteId ? "paused" : "uncertain";
            if ((error as { definite?: boolean })?.definite) status = "failed";
            if (saves.has(task.attemptId)) status = "unsaved";
            await patch({ status, remoteId, error: message(error) }, true);
            if (active()) setState({ open: true });
        } finally { clearInterval(timer); }
    };
    // 仅本次已确认的执行闭包等待空位。刷新后不从账本重新派发 queued。
    const dispatch = async () => {
        while (live(session)) {
            if (navigator.locks) {
                // 后台标签页的续租定时器可能被节流，执行期间同时持有账号名额锁。
                for (let slot = 0; slot < accountLimit; slot++) {
                    const name = "studio:slot:" + task.accountKey + ":" + slot;
                    const result = await navigator.locks.request(name, { ifAvailable: true }, (lock) => lock ? work() : "busy");
                    if (result !== "busy") return;
                }
            } else if (await work() !== "busy") return;
            await new Promise((resolve) => setTimeout(resolve, 1000));
        }
    };
    if (navigator.locks) await navigator.locks.request("studio:" + task.attemptId, { ifAvailable: true }, async (lock) => { if (lock) await dispatch(); });
    else await dispatch();
}

async function prepare(requests: Request[], valid: () => boolean, wait = false) {
    const session = current;
    if (!session || !live(session) || !getState().ready || preparing === session || getState().review || !requests.length) return false;
    preparing = session;
    const snapshot = getState().tasks;
    const items = requests.map((item) => ({ ...item, channelId: item.channelId ?? useConfigStore.getState().config[(item.kind + "ChannelId") as "imageChannelId"] }));
    const config = useConfigStore.getState().config;
    const unchanged = () => live(session) && valid() && items.every(({kind}) => {
        const key = (kind + "ChannelId") as "imageChannelId";
        const model = (kind + "Model") as "imageModel";
        const latest = useConfigStore.getState().config;
        return latest[key] === config[key] && latest[model] === config[model];
    });
    let estimate: Awaited<ReturnType<typeof prices>>;
    try {
        if (items.some((i) => !i.model.trim())) throw new Error("请先选择可用模型");
        estimate = await prices(items, false);
        if (!unchanged()) throw new Error("参数已改变，请重新生成清单");
    } catch (error) {
        if (live(session)) setState({ error: message(error), open: true });
        return false;
    } finally { if (preparing === session) preparing = null; }
    const id = nanoid();
    const { quotes, tokens } = estimate;
    const { user, gatewayUserId } = useUserStore.getState();
    const displayName = user?.displayName || user?.username;
    const account = [displayName, gatewayUserId ? "主站账号 " + gatewayUserId : undefined].filter(Boolean).join(" · ") || "本机访客";
    const approved = await new Promise<boolean>((resolve) => {
        let used = false;
        const answer: Review["answer"] = (yes, acknowledged) => {
            if (used || getState().review?.id !== id || (yes && summarizeQuotes(quotes).unknown && !acknowledged)) return;
            used = true;
            setState({ review: yes ? { id, items, quotes, account, tokens, busy: true, answer } : undefined });
            resolve(yes);
        };
        setState({ review: { id, items, quotes, account, tokens, busy: false, answer }, error: "", open: false });
    });
    if (!approved || !live(session)) return false;
    try {
        if (!unchanged() || JSON.stringify(await prices(items, true)) !== JSON.stringify(estimate) || !unchanged()) throw new Error("参数、权限或价格已变化，请重新确认");
        const tasks = items.map(({run: _run, ...item}, i): StudioTask => ({ ...item, quote: quotes[i].text, batchId: id, attemptId: nanoid(), itemId: item.input?.targetId || item.nodeId || nanoid(), createdAt: Date.now(), accountKey: studioNamespace(), tokenId: gatewayTokenId(item.channelId), status: "queued" }));
        await enqueue(tasks, snapshot);
        if (!live(session)) return false;
        setState({ review: undefined, tasks: [...tasks, ...getState().tasks] });
        const batchRun = runLimited(tasks, (task) => execute(task, session, items[tasks.indexOf(task)].run));
        if (wait) await batchRun;
        else void batchRun.catch((error) => { if (live(session)) setState({ error: message(error), open: true }); });
        return live(session);
    } catch (error) {
        if (live(session)) setState({ error: message(error), open: true });
        return false;
    } finally { if (getState().review?.id === id) setState({ review: undefined }); }
}

export function confirmMedia(items: MediaPlan[], valid: () => boolean = () => true) {
    if (items.length > 12) { setState({ error: "每次最多确认 12 个画布节点，请分批操作", open: true }); return Promise.resolve(false); }
    return prepare(items, valid);
}

export function submitStudio(inputs: StudioInput[], valid: () => boolean = () => true) {
    const frozen = structuredClone(inputs);
    return prepare(frozen.map((input) => {
        input.refs = input.refs.map((ref) => ref.storageKey ? { ...ref, dataUrl: "", url: undefined } : ref);
        const { kind, label, model, channelId, seconds, size, quality, refs } = input;
        const details = [size, quality, seconds && seconds + " 秒", input.audio && "伴音", refs.map((r) => r.name).join(" → "), input.prompt].filter(Boolean).join(" · ");
        return { kind, label, model, channelId, seconds, resolution: quality, input, details };
    }), valid);
}

export function bindStudioTasks() {
    const session = captureAccountSession();
    if (!session) return;
    current = session;
    let loading = false;
    async function refresh() {
        if (!session || !live(session) || loading) return;
        loading = true;
        try {
            const rows = await readTasks(studioNamespace());
            if (!live(session)) return;
            const resume: StudioTask[] = [];
            for (const row of rows) {
                if ((row.leaseUntil || 0) > Date.now()) continue;
                if (row.status !== "submitting" && row.status !== "running") continue;
                if (row.remoteId?.trim()) {
                    if (row.input) resume.push(row);
                    continue;
                }
                const changed = await updateAttempt(row, (v) => !v.remoteId?.trim() && (v.leaseUntil || 0) <= Date.now() && v.status === row.status ? { status: "uncertain", remoteId: undefined, error: "提交曾中断，请核对用量，避免重复付费" } : null);
                if (changed) Object.assign(row, changed);
            }
            if (!live(session)) return;
            setState({ tasks: rows.sort((a,b) => b.createdAt - a.createdAt), ready: true });
            await runLimited(resume, (row) => execute(row, session, undefined, true));
        } catch (error) { if (live(session)) setState({ error: message(error) }); }
        finally { loading = false; }
    }
    void refresh();
    const timer = setInterval(refresh, 12000);
    return () => {
        clearInterval(timer);
        if (current !== session) return;
        current = null;
        getState().review?.answer(false);
        saves.clear();
        setState({ review: undefined, tasks: [], error: "", ready: false, open: false });
        // 本地缓存同一账号重进时由下一次 bind 重新读取，不携带旧会话闭包。
    };
}

export function canResave(task: StudioTask) { return saves.has(task.attemptId); }
export async function manageTask(task: StudioTask, action: "stop" | "query" | "save" | "retry") {
    const session = current;
    if (!session || !live(session) || task.accountKey !== studioNamespace()) return;
    try {
        if (action === "query") return await execute(task, session, undefined, true);
        if (action === "save") {
            const save = saves.get(task.attemptId);
            if (!save) return;
            saves.delete(task.attemptId);
            try {
                const workId = await save();
                const saved = await updateAttempt(task, (row) => row.status === "unsaved" ? { workId, status: "success", error: undefined } : null);
                if (saved && live(session)) present(saved);
            } catch (error) { if (live(session)) saves.set(task.attemptId, save); throw error; }
            return;
        }
        if (task.status === "queued") {
            const stopped = await updateAttempt(task, (row) => row.status === "queued" ? { status: "stopped" } : null);
            if (!stopped || !live(session)) return;
            present(stopped);
        }
        if (action === "retry" && task.input && ["queued", "failed", "stopped"].includes(task.status)) await submitStudio([task.input]);
    } catch (error) { if (live(session)) setState({ error: message(error), open: true }); }
}
