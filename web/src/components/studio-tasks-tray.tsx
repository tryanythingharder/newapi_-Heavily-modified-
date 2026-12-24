"use client";

import { Check, CircleAlert, Download, LoaderCircle, RefreshCw, RotateCcw, Save, Square, X } from "lucide-react";
import { useState } from "react";
import { summarizeQuotes } from "@/app/(user)/studio/price-estimate";
import { btn, Modal, cn } from "@/app/(user)/studio/ui";
import type { GatewayTokenOption } from "@/services/api/gateway";
import { useUserStore } from "@/stores/use-user-store";
import { canResave, confirmMedia, manageTask, useStudioTasks } from "@/stores/studio-tasks";

const labels = { queued: "待提交", submitting: "正在提交", running: "进行中", success: "已完成", failed: "失败", uncertain: "待核实", paused: "查询暂停", unsaved: "已生成 · 待保存", stopped: "已停止" } as const;

export function StudioTaskButton({ className }: { className?: string } = {}) {
    const tasks = useStudioTasks((state) => state.tasks);
    const setOpen = useStudioTasks.setState;
    const count = tasks.filter((task) => ["submitting", "running", "uncertain", "unsaved", "paused"].includes(task.status)).length;
    return <button type="button" className={cn(btn.ghost, className)} onClick={() => setOpen({ open: true })} aria-label="打开任务列表">
        <RefreshCw className={cn("size-3.5", count > 0 && "animate-spin")} aria-hidden="true" />任务{count > 0 && <span className="rounded-full bg-foreground px-1.5 text-[11px] text-background">{count}</span>}
    </button>;
}

/** 任务抽屉挂载在账户内容外，切换创作台、电商、画布和作品库时不中断。 */
export function StudioTasksTray() {
    const open = useStudioTasks((state) => state.open);
    const tasks = useStudioTasks((state) => state.tasks);
    const review = useStudioTasks((state) => state.review);
    const error = useStudioTasks((state) => state.error);
    const [acknowledgedReview, setAcknowledgedReview] = useState<string>();
    const ack = !!review && acknowledgedReview === review.id;
    const update = (value: Partial<{ open: boolean; error: string }>) => useStudioTasks.setState(value);
    const closeReview = () => review?.answer(false);
    const summary = review ? summarizeQuotes(review.quotes) : undefined;
    const totalCount = review?.items.length || 0;
    const quantity = totalCount + (review?.items.every(({ kind }) => kind === "image") ? " 张图片"
        : review?.items.every(({ kind }) => kind === "video") ? " 段视频" : " 项");
    const firstToken = review?.tokens[0];
    const mixedTokens = review?.tokens.some((token) => token?.id !== firstToken?.id);
    return <>
        <Modal open={open} title="任务与作品批次" onClose={() => update({ open: false })}>
            <div className="space-y-3">
                {error && <p role="alert" className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">{error}</p>}
                {!tasks.length && <p className="py-8 text-center text-xs text-muted-foreground">暂无本账号的创作任务。生成前会先展示本次确认清单。</p>}
                {tasks.map((task) => <article key={task.attemptId} className="rounded-2xl border border-foreground/10 p-3">
                    <div className="flex items-start gap-2">
                        <span className="mt-0.5" aria-hidden="true">{[ "submitting", "running", "queued"].includes(task.status) ? <LoaderCircle className="size-4 animate-spin" /> : task.status === "success" ? <Check className="size-4" /> : task.status === "failed" || task.status === "unsaved" ? <CircleAlert className="size-4" /> : <Square className="size-3" />}</span>
                        <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium">{task.label}</p>
                            <p className="mt-1 text-xs text-muted-foreground">{labels[task.status]}{task.progress !== undefined && task.status === "running" ? " · " + task.progress + "%" : ""} · {task.model}</p>
                            <p className="mt-1 text-xs text-muted-foreground">{task.quote}</p>
                            {task.error && <p role="alert" className="mt-1 break-words text-xs text-amber-700 dark:text-amber-300">{task.error}</p>}
                            {task.remoteId && <p className="mt-1 break-all text-[11px] text-muted-foreground">主站任务编号 {task.remoteId}</p>}
                            {task.status === "uncertain" && <p className="mt-1 text-xs text-muted-foreground">提交中断，不会自动重发。请先到主站用量或任务日志核实，再决定是否重试。</p>}
                            <div className="mt-2 flex flex-wrap gap-1.5">
                                {task.status === "queued" && <button type="button" className={btn.outline} onClick={() => void manageTask(task, "stop")}>移除未发项</button>}
                                {["running", "paused", "unsaved", "uncertain"].includes(task.status) && task.remoteId && !canResave(task) && <button type="button" className={btn.outline} onClick={() => void manageTask(task, "query")}><RefreshCw className="size-3" />继续查询</button>}
                                {canResave(task) && <button type="button" className={btn.outline} onClick={() => void manageTask(task, "save")}><Save className="size-3" />保存原结果</button>}
                                {["failed", "stopped"].includes(task.status) && task.input && <button type="button" className={btn.outline} onClick={() => void manageTask(task, "retry")}><RotateCcw className="size-3" />重试此项</button>}
                                {task.status === "success" && task.workId && <button type="button" className={btn.outline} onClick={() => { if (task.workId) void download(task.workId, task.kind).catch(() => update({ error: "下载失败，请稍后重试" })); }}><Download className="size-3" />下载</button>}
                            </div>
                        </div>
                    </div>
                </article>)}
                <p className="text-[11px] leading-5 text-muted-foreground">费用以主站结算为准；这里不会自行扣款、退回余额或生成账单。离开页面后只恢复已有任务查询，不会自动提交新任务。</p>
            </div>
        </Modal>
        <Modal open={Boolean(review)} title="确认本次生成清单" onClose={closeReview} busy={review?.busy}
            footer={<>
                <button type="button" className={btn.ghost} disabled={review?.busy} onClick={closeReview}>取消</button>
                <button type="button" className={btn.primary} disabled={review?.busy || Boolean(summary?.unknown && !ack)} onClick={() => review?.answer(true, ack)}>
                    {review?.busy && <LoaderCircle className="size-4 animate-spin" />}
                    {review?.busy ? "正在提交…" : "确认并生成 " + quantity}
                </button>
            </>}>
            {review && summary && <div className="space-y-3">
                <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 rounded-xl bg-muted/60 p-3 text-sm">
                    <dt className="text-muted-foreground">账号</dt><dd className="break-words font-medium">{review.account}</dd>
                    {!mixedTokens && <><dt className="text-muted-foreground">调用方式</dt><dd className="break-words">{tokenLabel(firstToken)}</dd></>}
                    <dt className="text-muted-foreground">生成数量</dt><dd>{quantity}</dd>
                    <dt className="text-muted-foreground">费用预估</dt><dd className="font-medium tabular-nums">{summary.total ?? "按实际用量结算"}</dd>
                </dl>
                {review.items.map((item, index) => <div key={index} className="space-y-1.5 rounded-xl border border-foreground/10 p-3">
                    <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
                        <p className="text-sm font-medium">{item.label}</p>
                        <span className="text-xs tabular-nums text-muted-foreground">{review.quotes[index]?.text}</span>
                    </div>
                    <p className="break-words text-xs text-muted-foreground">{[item.model, item.input?.size, item.resolution, item.seconds ? item.seconds + " 秒" : "", item.input?.audio ? "伴音" : ""].filter(Boolean).join(" · ")}</p>
                    {mixedTokens && <p className="break-words text-xs text-muted-foreground">{tokenLabel(review.tokens[index])}</p>}
                    {item.input?.refs.length ? <ul aria-label="本次参考素材" className="space-y-0.5 break-words text-xs text-muted-foreground">
                        {item.input.refs.map((ref, i) => <li key={i}>{ref.role === "first_frame" ? "首帧" : ref.role === "last_frame" ? "尾帧" : "参考图 " + (i + 1)} · {ref.name || "未命名素材"}</li>)}
                    </ul> : null}
                    {item.input ? <details className="text-sm">
                        <summary className="w-fit cursor-pointer text-xs">查看提示词</summary>
                        <p className="mt-2 whitespace-pre-wrap break-words text-xs leading-5 text-muted-foreground">{item.input.prompt}</p>
                    </details> : item.details && <p className="break-words text-xs text-muted-foreground">{item.details}</p>}
                </div>)}
                {summary.unknown > 0 && <label className="flex cursor-pointer items-start gap-2.5 rounded-xl bg-muted/60 p-3 text-sm">
                    <input type="checkbox" className="mt-1" checked={ack} onChange={(event) => setAcknowledgedReview(event.target.checked ? review.id : undefined)} />
                    <span>{summary.unknown} 项无法预估固定金额{summary.mixed ? "，计费币种不同" : ""}。我已了解并同意按实际用量结算。</span>
                </label>}
            </div>}
        </Modal>
    </>;
}

function tokenLabel(token?: GatewayTokenOption | null) {
    return token ? [token.name || "令牌 " + token.id, token.group].filter(Boolean).join(" · ") : "本地配置渠道";
}

async function download(workId: string, kind: "image" | "video" | "audio" | "text") {
    const session = useUserStore.getState().captureAccountSession();
    if (!session) throw new Error("请先登录");
    const { resolveWork } = await import("@/app/(user)/studio/works-library");
    const work = await resolveWork(workId, session.accountKey, () => useUserStore.getState().isAccountSessionCurrent(session));
    if (!work?.url) throw new Error("作品已不可用");
    if (!["image", "video"].includes(kind)) return;
    const { downloadRemoteMedia } = await import("@/services/file-storage");
    const blob = await downloadRemoteMedia(work.url);
    if (!blob.size) throw new Error("下载失败");
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = (work.prompt.slice(0, 24) || "作品") + (kind === "video" ? ".mp4" : ".png");
    a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
