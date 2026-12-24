"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { btn, Modal } from "@/app/(user)/studio/ui";
import { useStudioScope, type Scope } from "@/app/(user)/studio/use-studio-scope";
import { prepareStudioDownload, type DownloadItem } from "@/lib/studio-download";

type Job = { scope: Scope; controller: AbortController; url?: string };
type Download = {
    items: DownloadItem[];
    completed: number;
    ready?: { name: string; url: string; attempted: boolean };
    entries?: (File | null)[];
    error?: string;
};

function release(job: Job | null) {
    job?.controller.abort();
    if (job?.url) URL.revokeObjectURL(job.url);
}

export function useStudioDownload(active: () => boolean): { download: (items: DownloadItem[]) => void; busy: boolean; dialog: ReactNode } {
    const scope = useStudioScope();
    const job = useRef<Job | null>(null);
    const [state, setState] = useState<Download>();
    const busy = !!state && !state.ready && !state.error;

    function close() {
        release(job.current);
        job.current = null;
        setState(undefined);
    }
    useEffect(() => {
        setState(undefined);
        return () => {
            release(job.current);
            job.current = null;
        };
    }, [scope]);

    function start(items: DownloadItem[], previous?: (File | null)[]) {
        if (!items.length || !scope?.active() || !active() || (job.current && !previous)) return;
        release(job.current);
        const task: Job = { scope, controller: new AbortController() };
        job.current = task;
        const valid = () => job.current === task && scope.active() && active();
        const progress = (completed: number) => { if (valid()) setState({ items, completed }); };
        progress(0);
        void prepareStudioDownload(items, scope.session.accountKey, valid, task.controller.signal, progress, previous).then((data) => {
            if (!valid() || !data) return;
            const { result, entries, failed } = data;
            const next: Download = { items, completed: items.length };
            if (failed) {
                next.entries = entries;
                const missing = entries.flatMap((file, i) => file ? [] : [i + 1]);
                next.error = (items.length > 1 ? "第 " + missing.join("、") + " 张" : "") + "原图读取失败，请检查网络或原图是否可用。";
            }
            if (result) {
                const url = task.url = URL.createObjectURL(result);
                const link = document.createElement("a");
                let attempted = false;
                if (!failed && navigator.userActivation?.isActive && "download" in link) {
                    link.href = url;
                    link.download = result.name;
                    try { link.click(); attempted = true; } catch { /* 保留手动保存入口 */ }
                }
                next.ready = { name: result.name, url, attempted };
            }
            if (valid()) setState(next);
        }).catch(() => {
            if (valid()) setState({ items, completed: items.length, error: "文件准备失败，请重试或减少选择的图片数量。", entries: previous || [] });
        });
    }

    const dialog = state && scope && job.current?.scope === scope && scope.active() && active() && createPortal(
        <Modal open title={state.items.length > 1 ? "打包下载原图" : "下载原图"} onClose={close} footer={<>
            <button type="button" className={btn.ghost} onClick={close}>{busy ? "取消" : "关闭"}</button>
            {state.error && <button type="button" className={btn.outline} onClick={() => start(state.items, state.entries)}>{state.ready ? "重试失败项" : "重试"}</button>}
            {state.ready && <a className={btn.primary} href={state.ready.url} download={state.ready.name}
                onClick={(e) => { if (!scope.active() || !active() || job.current?.url !== state.ready?.url) e.preventDefault(); }}>保存文件</a>}
        </>}>
            {busy && <p role="status">{state.completed === state.items.length ? "正在打包…" : "正在读取原图 " + state.completed + " / " + state.items.length}</p>}
            {state.error && <p role="alert" className="mb-2">{state.error}</p>}
            {state.ready && <p role="status" className="break-all">{state.ready.name} 已准备好。{state.ready.attempted ? "如下载未开始，请点击“保存文件”。" : "请点击“保存文件”下载。"}</p>}
        </Modal>, document.body,
    );
    return { download: (items) => start([...items]), busy, dialog };
}
