"use client";

import { AlertTriangle, Copy, RefreshCw, RotateCw } from "lucide-react";
import { useState } from "react";
import { useCanvasStore } from "../stores/use-canvas-store";

/** 保存失败或冲突时保留本地内容，并且只在用户主动选择后覆盖、重载或复制。 */
export function CanvasSaveNotice() {
    const conflicts = useCanvasStore((state) => state.saveConflicts);
    const projects = useCanvasStore((state) => state.projects);
    const resolve = useCanvasStore((state) => state.resolveProjectConflict);
    const [busy, setBusy] = useState("");
    const [error, setError] = useState("");
    const entries = Object.entries(conflicts);
    if (!entries.length) return null;
    const run = async (id: string, action: "reload" | "copy" | "retry") => {
        if (busy) return;
        setBusy(id + ":" + action); setError("");
        try { await resolve(id, action); }
        catch (cause) { setError(cause instanceof Error ? cause.message : "操作失败，请稍后重试"); }
        finally { setBusy(""); }
    };
    return <aside aria-label="画布保存提示" className="fixed bottom-4 left-4 z-[1200] max-h-[60dvh] w-[min(92vw,26rem)] space-y-2 overflow-y-auto rounded-2xl border border-amber-500/35 bg-background p-3 text-foreground shadow-xl">
        <p className="text-xs font-medium">画布云端保存</p>
        {error && <p role="alert" className="text-xs text-amber-700 dark:text-amber-300">{error}</p>}
        {entries.map(([id, conflict]) => <div key={id} className="space-y-2 rounded-xl bg-muted/60 p-2.5">
            <div className="flex items-start gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden="true" /><div className="min-w-0 text-xs"><p className="break-words font-medium">{projects.find((p) => p.id === id)?.title || "画布项目"}</p><p className="mt-0.5 text-muted-foreground">{conflict.message}</p></div></div>
            <div className="flex flex-wrap gap-1.5">
                {conflict.currentRevision == null && !conflict.deleted && <button type="button" disabled={!!busy} className="inline-flex items-center gap-1 rounded-lg border border-foreground/15 px-2 py-1 text-[11px] disabled:opacity-40" onClick={() => void run(id, "retry")}><RotateCw className="size-3" />重试保存</button>}
                {!conflict.deleted && <button type="button" disabled={!!busy} className="inline-flex items-center gap-1 rounded-lg border border-foreground/15 px-2 py-1 text-[11px] disabled:opacity-40" onClick={() => void run(id, "reload")}><RefreshCw className="size-3" />重新加载云端版本</button>}
                <button type="button" disabled={!!busy} className="inline-flex items-center gap-1 rounded-lg border border-foreground/15 px-2 py-1 text-[11px] disabled:opacity-40" onClick={() => void run(id, "copy")}><Copy className="size-3" />{busy === id + ":copy" ? "正在另存…" : "另存本地副本"}</button>
            </div>
        </div>)}
    </aside>;
}
