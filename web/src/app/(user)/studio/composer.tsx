"use client";

import { ArrowUp, ImagePlus, LoaderCircle, X } from "lucide-react";
import { nanoid } from "nanoid";
import { useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "zustand";

import { usePageHistoryScope } from "@/components/workflows/page-history-storage";
import { ModelPicker } from "@/components/model-picker";
import { uploadImage } from "@/services/image-storage";
import { useConfigStore, useEffectiveConfig } from "@/stores/use-config-store";
import { submitStudio, useStudioTasks } from "@/stores/studio-tasks";
import type { StudioTask } from "@/stores/studio-types";
import type { StudioInput } from "@/stores/studio-types";
import type { ReferenceImage } from "@/types/image";
import { studioCapabilities } from "./capabilities";
import { resolveWork } from "./works-library";
import { cn, useToast } from "./ui";

export type Studio = ReturnType<typeof import("./store").createStudio>;

/** 兼容轻量画布的工作台内嵌输入；提交仍走共享审批、限流与作品入库。 */
export function PromptCard(props: { kind: "image" | "video"; store?: Studio; placeholder?: string; autoFocus?: boolean; initialPrompt?: string; initialRefs?: ReferenceImage[]; onGenerated?: (item: import("./store").StudioItem) => void }) {
    const toast = useToast();
    const { session, active } = usePageHistoryScope();
    const config = useConfigStore((state) => state.config);
    const updateConfig = useConfigStore((state) => state.updateConfig);
    const effective = useEffectiveConfig();
    const [prompt, setPrompt] = useState(props.initialPrompt || "");
    const [refs, setRefs] = useState<ReferenceImage[]>(props.initialRefs || []);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const file = useRef<HTMLInputElement>(null);
    const kind = props.kind;
    const model = kind === "image" ? effective.imageModel || effective.model : effective.videoModel;
    const channelId = kind === "image" ? config.imageChannelId : config.videoChannelId;
    const caps = studioCapabilities(kind, model);

    async function addFiles(files: FileList | null) {
        if (!files?.length) return;
        if (refs.length >= caps.maxRefs) { toast("当前模型未核实支持更多参考图，请换模型", "error"); return; }
        for (const item of Array.from(files).slice(0, Math.max(0, caps.maxRefs - refs.length))) {
            if (!item.type.startsWith("image/")) { toast("只支持图片参考", "error"); continue; }
            try {
                const stored = await uploadImage(item, { localOnly: true });
                if (active()) setRefs((value) => [...value, { id: stored.storageKey, name: item.name, type: item.type, dataUrl: stored.url, storageKey: stored.storageKey }]);
            } catch { toast("参考图保存失败", "error"); }
        }
    }

    async function run() {
        const text = prompt.trim();
        if (!text || busy || !caps.sizes.length) return;
        const targetId = "composer:" + nanoid();
        const input: StudioInput = { source: "studio", kind, label: "画布助手内生成", prompt: text, model, channelId, size: kind === "image" ? effective.size || "auto" : effective.videoSize, quality: kind === "image" ? effective.quality : effective.vquality, seconds: kind === "video" ? Number(effective.videoSeconds) || 5 : undefined, refs: refs.map((ref) => ({ ...ref, role: "reference" })), targetId };
        setBusy(true); setError("");
        const finish = () => setBusy(false);
        try {
            const accepted = await submitStudio([input], () => active());
            if (!accepted) { finish(); return; }
            const completed = await new Promise<import("@/stores/studio-types").StudioTask | undefined>((resolve) => {
                const check = (tasks: StudioTask[]) => {
                    const task = tasks.find((item) => item.input?.targetId === targetId);
                    if (task && ["success", "failed", "uncertain", "paused", "unsaved", "stopped"].includes(task.status)) { stop(); resolve(task); }
                };
                const stop = useStudioTasks.subscribe((state) => check(state.tasks));
                check(useStudioTasks.getState().tasks);
            });
            if (completed?.status === "success" && completed.workId) {
                const work = await resolveWork(completed.workId, session.accountKey || "local-guest", () => true);
                if (work && active()) {
                    const item = { ...work, kind: work.kind, status: "成功", logId: work.logId } as import("./store").StudioItem;
                    props.store?.setState((state) => ({ [kind]: [item, ...state[kind]] }));
                    props.onGenerated?.(item);
                    setPrompt(""); setRefs([]);
                }
            } else if (completed?.error) setError(completed.error);
        } catch (cause) { setError(cause instanceof Error ? cause.message : "生成失败"); }
        finally { finish(); }
    }

    return (
        <div className="rounded-3xl border border-foreground/10 bg-background p-3 shadow-sm">
            {refs.length > 0 && <div className="mb-2 flex flex-wrap gap-2">{refs.map((item) =>
                <span key={item.id} className="relative size-14 overflow-hidden rounded-xl border border-foreground/10"><img src={item.dataUrl} alt="" className="size-full object-cover" /><button type="button" aria-label="移除参考图" onClick={() => setRefs((value) => value.filter((r) => r.id !== item.id))} className="absolute right-0.5 top-0.5 grid size-4 place-items-center rounded-full bg-black/60 text-white"><X className="size-2.5" /></button></span>)}</div>}
            <textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} rows={3} autoFocus={props.autoFocus} aria-label="提示词"
                onKeyDown={(event) => { if ((event.ctrlKey || event.metaKey) && event.key === "Enter") { event.preventDefault(); void run(); } }}
                placeholder={props.placeholder || (kind === "image" ? "描述你想要的画面：主体、风格、构图、光线……" : "描述你想要的画面：主体、动作、场景、镜头、光线……")}
                className="block w-full resize-none bg-transparent px-1 text-[15px] leading-7 outline-none placeholder:text-muted-foreground/70" />
            <div className="mt-2 flex flex-wrap items-center gap-2">
                <button type="button" aria-label="添加参考图" title="添加参考图" onClick={() => file.current?.click()} disabled={busy || refs.length >= caps.maxRefs}
                    className="grid size-9 place-items-center rounded-full border border-foreground/10 text-muted-foreground transition hover:text-foreground disabled:opacity-40"><ImagePlus className="size-4" /></button>
                <input ref={file} hidden type="file" accept="image/*" multiple onChange={(event) => { void addFiles(event.target.files); event.target.value = ""; }} />
                <div className="min-w-0 max-w-full basis-56">
                    <ModelPicker config={config} value={model} capability={kind} channelId={channelId} hideChannelName
                        onChange={(value, nextChannel) => { updateConfig(kind === "image" ? "imageModel" : "videoModel", value); if (nextChannel) updateConfig(kind === "image" ? "imageChannelId" : "videoChannelId", nextChannel); }} fullWidth />
                </div>
                <button type="button" aria-label={kind === "image" ? "生成图片" : "生成视频"} disabled={!prompt.trim() || busy || !caps.sizes.length} onClick={() => void run()}
                    className="ml-auto grid size-10 place-items-center rounded-full bg-foreground text-background transition hover:opacity-85 disabled:bg-muted disabled:text-muted-foreground">
                    {busy ? <LoaderCircle className="size-5 animate-spin" /> : <ArrowUp className="size-5" />}
                </button>
            </div>
            {error && <p role="alert" className="mt-2 px-1 text-xs text-red-600 dark:text-red-400">{error}</p>}
            {busy && <p role="status" className="mt-2 px-1 text-xs text-muted-foreground">正在确认或等待画布节点结果…</p>}
        </div>
    );
}

export function Composer(props: { kind: "image" | "video"; store: Studio; autoFocus?: boolean }) {
    return <PromptCard kind={props.kind} store={props.store} autoFocus={props.autoFocus} />;
}

export function Results(props: { kind: "image" | "video"; store: Studio; onChoose: (v: import("./store").StudioItem) => void; selected?: string }) {
    const items = useStore(props.store, (s) => s[props.kind]);
    const recent = useMemo(() => items.filter((value) => value.url || value.status === "生成中").slice(0, 16), [items]);
    if (!recent.length) return null;
    return <div className="flex gap-2 overflow-x-auto p-1">{recent.map((item) =>
        <button key={item.id} type="button" disabled={!item.url} title={item.prompt} aria-label={item.prompt || "预览作品"} onClick={() => props.onChoose(item)}
            className={cn("grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl bg-muted text-xs", props.selected === item.id && "ring-2 ring-foreground ring-offset-2 ring-offset-background")}>
            {!item.url ? "生成中" : props.kind === "image" ? <img alt="" src={item.url} className="size-full object-cover" /> : <video muted preload="metadata" src={item.url} className="size-full object-cover" />}
        </button>)}</div>;
}
