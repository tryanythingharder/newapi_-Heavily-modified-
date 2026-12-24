"use client";

import { AlertTriangle, Check, Images, LoaderCircle, Lock } from "lucide-react";
import { buildInputs, pending, type Batch, type Settings, type Target } from "./plan";
import s from "./shop.module.css";

export function submissionInputs(batch: Batch, chosen: Target[], settings: Settings, sample = false) {
    const intent = sample ? "试样" : chosen[0]?.versions.length ? "重做" : "补齐清单";
    const status = new Map(pending(chosen).map((target) => [target.id, target.latest?.status]));
    return buildInputs(batch, chosen, settings).map((input) => {
        const previous = input.targetId && status.get(input.targetId);
        const retry = previous === "failed" ? "失败后重试" : previous === "stopped" ? "停止后重提" : "";
        return { ...input, label: ["电商生图", intent, retry, input.label].filter(Boolean).join(" · ") };
    });
}

type Props = {
    batch: Batch;
    items: Target[];
    stateOf: (target: Target) => string;
    canAct: (target: Target) => boolean;
    actionLabel: (target: Target) => string;
    onAct: (target: Target) => void;
};

export function BatchQueue({ batch, items, stateOf, canAct, actionLabel, onAct }: Props) {
    const waiting = pending(items).length;
    const running = items.filter((item) => item.blocked).length;
    const done = items.filter((item) => !item.blocked && item.versions.length > 0 && item.latest?.status !== "failed" && item.latest?.status !== "stopped").length;
    const failed = items.filter((item) => !item.lock && item.latest?.status === "failed").length;
    const stopped = items.filter((item) => !item.lock && item.latest?.status === "stopped").length;

    return <section className={s.queue} aria-label="批量队列">
        <header className={s.queueHead}>
            <h2 className={s.panelTitle}>提交进度</h2>
            <p className={s.queueStats} aria-label="队列状态统计">
                <span>共 {items.length} 项</span>
                <span data-tone="pending">待出 {waiting}</span>
                <span data-tone="running">进行中 {running}</span>
                <span data-tone="done">完成 {done}</span>
                <span data-tone="failed">失败 {failed}</span>
                {stopped > 0 && <span data-tone="failed">已停止 {stopped}</span>}
            </p>
        </header>
        {items.length ? <ol className={s.queueList}>
            {items.map((target, index) => {
                const status = target.latest?.status;
                const active = status === "queued" || status === "submitting" || status === "running";
                const tone = target.lock ? "locked" : active ? "running" : target.blocked ? "wait" : status === "failed" || status === "stopped" ? "failed" : target.versions.length ? "done" : "pending";
                const meta = [target.line.key === "detail" ? "实拍细节" : target.line.size, target.versions.length ? `已有 ${target.versions.length} 版` : "", target.latest?.error || ""].filter(Boolean).join(" · ");
                return <li key={target.id} className={s.queueRow} data-tone={tone}>
                    <span className={s.queueDot} aria-hidden="true">{tone === "running" ? <LoaderCircle size={13} className="animate-spin" /> : tone === "done" ? <Check size={12} /> : tone === "failed" || tone === "wait" ? <AlertTriangle size={12} /> : tone === "locked" ? <Lock size={11} /> : index + 1}</span>
                    <div className={s.queueInfo}>
                        <strong title={target.label}>{target.label}</strong>
                        <small title={meta || undefined}>{meta}</small>
                    </div>
                    <span className={s.queueState}>{stateOf(target)}</span>
                    <button type="button" className={s.queueBtn} disabled={!canAct(target)} onClick={() => onAct(target)}>{actionLabel(target)}</button>
                </li>;
            })}
        </ol> : <div className={s.queueEmpty}>
            <Images size={18} />
            <p>{batch.flow === "fashion" ? "在批量矩阵中勾选搭配后，每个镜头的提交状态、失败重试与进度会列在这里。" : "勾选镜头并补齐商品素材后，提交状态会列在这里。"}</p>
        </div>}
    </section>;
}
