"use client";

import { ArrowUp, ImagePlus, LoaderCircle, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useStore } from "zustand";

import { ModelPicker } from "@/components/model-picker";
import { uploadImage } from "@/services/image-storage";
import { useConfigStore, useEffectiveConfig } from "@/stores/use-config-store";
import type { ReferenceImage } from "@/types/image";
import { useGenerator } from "./engine";
import { StudioPrice } from "./price";
import type { createStudio, MediaKind, StudioItem } from "./store";
import { cn, useToast } from "./ui";

export type Studio = ReturnType<typeof createStudio>;
const MAX_REFS = 4;

export function PromptCard({ kind, store, placeholder, autoFocus, initialPrompt, initialRefs, onGenerated }: { kind: MediaKind; store?: Studio; placeholder?: string; autoFocus?: boolean; initialPrompt?: string; initialRefs?: ReferenceImage[]; onGenerated?: (item: StudioItem) => void }) {
    const toast = useToast();
    const { busy, progress, error, submit, results } = useGenerator(kind);
    const config = useConfigStore((state) => state.config);
    const updateConfig = useConfigStore((state) => state.updateConfig);
    const effective = useEffectiveConfig();
    const [prompt, setPrompt] = useState(initialPrompt || "");
    const [refs, setRefs] = useState<ReferenceImage[]>(initialRefs || []);
    const file = useRef<HTMLInputElement>(null);
    const model = kind === "image" ? effective.imageModel || effective.model : effective.videoModel;
    const channelId = kind === "image" ? config.imageChannelId : config.videoChannelId;

    async function addFiles(files: FileList | null) {
        if (!files?.length) return;
        for (const item of Array.from(files).slice(0, MAX_REFS - refs.length)) {
            if (!item.type.startsWith("image/")) { toast("只支持图片参考", "error"); continue; }
            try {
                const stored = await uploadImage(item, { localOnly: true });
                setRefs((value) => [...value, { id: stored.storageKey, name: item.name, type: item.type, dataUrl: stored.url, storageKey: stored.storageKey }]);
            } catch { toast("参考图保存失败", "error"); }
        }
    }

    async function run() {
        const text = prompt.trim();
        if (!text || busy) return;
        const added = await submit(text, refs);
        if (!added) return;
        setPrompt(""); setRefs([]);
        if (store) {
            store.setState((state) => ({ [kind]: [{ ...added, status: "成功", logId: added.logId }, ...state[kind]] }));
        }
        onGenerated?.({ ...added, status: "成功" });
    }

    return (
        <div className="rounded-3xl border border-foreground/10 bg-background p-3 shadow-sm">
            {refs.length > 0 && (
                <div className="mb-2 flex flex-wrap gap-2">
                    {refs.map((item) => (
                        <span key={item.id} className="relative size-14 overflow-hidden rounded-xl border border-foreground/10">
                            <img src={item.dataUrl} alt="" className="size-full object-cover" />
                            <button type="button" aria-label="移除参考图" onClick={() => setRefs((v) => v.filter((r) => r.id !== item.id))}
                                className="absolute right-0.5 top-0.5 grid size-4 place-items-center rounded-full bg-black/60 text-white"><X className="size-2.5" /></button>
                        </span>
                    ))}
                </div>
            )}
            <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={3} autoFocus={autoFocus} aria-label="提示词"
                onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); void run(); } }}
                placeholder={placeholder || (kind === "image" ? "描述你想要的画面：主体、风格、构图、光线……" : "描述你想要的画面：主体、动作、场景、镜头、光线……")}
                className="block w-full resize-none bg-transparent px-1 text-[15px] leading-7 outline-none placeholder:text-muted-foreground/70" />
            <div className="mt-2 flex flex-wrap items-center gap-2">
                <button type="button" aria-label="添加参考图" title="添加参考图" onClick={() => file.current?.click()} disabled={busy || refs.length >= MAX_REFS}
                    className="grid size-9 place-items-center rounded-full border border-foreground/10 text-muted-foreground transition hover:text-foreground disabled:opacity-40"><ImagePlus className="size-4" /></button>
                <input ref={file} hidden type="file" accept="image/*" multiple onChange={(e) => { void addFiles(e.target.files); e.target.value = ""; }} />
                <div className="min-w-0 max-w-full basis-56">
                    <ModelPicker config={config} value={model} capability={kind} channelId={channelId} hideChannelName
                        onChange={(value, nextChannel) => { updateConfig(kind === "image" ? "imageModel" : "videoModel", value); if (nextChannel) updateConfig(kind === "image" ? "imageChannelId" : "videoChannelId", nextChannel); }} fullWidth />
                </div>
                <div className="ml-auto flex items-center gap-2">
                    <StudioPrice model={model} channelId={channelId} kind={kind} count={1} seconds={Number(effective.videoSeconds) || undefined} resolution={kind === "video" ? effective.vquality : undefined} />
                    <button type="button" aria-label={kind === "image" ? "生成图片" : "生成视频"} disabled={!prompt.trim() || busy} onClick={() => void run()}
                        className="grid size-10 place-items-center rounded-full bg-foreground text-background transition hover:opacity-85 disabled:bg-muted disabled:text-muted-foreground">
                        {busy ? <LoaderCircle className="size-5 animate-spin" /> : <ArrowUp className="size-5" />}
                    </button>
                </div>
            </div>
            {(busy || error) && (
                <p role="status" className={cn("mt-2 px-1 text-xs", error ? "text-red-600 dark:text-red-400" : "text-muted-foreground")}>
                    {error || (progress > 0 ? `生成中 ${progress}%` : "正在生成…")}
                </p>
            )}
        </div>
    );
}

export function Composer({ kind, store, autoFocus }: { kind: MediaKind; store: Studio; autoFocus?: boolean }) {
    const draft = useStore(store, (s) => s.draft);
    const value = draft && draft.kind === kind ? draft.value : undefined;
    const initialRefs: ReferenceImage[] = value?.image?.url
        ? [{ id: "draft-image", name: "reference.png", type: value.image.mimeType || "image/png", dataUrl: value.image.url, storageKey: value.image.storageKey }]
        : [];
    return <PromptCard kind={kind} store={store} autoFocus={autoFocus} initialPrompt={value?.prompt} initialRefs={initialRefs} />;
}

export function Results({ kind, store, onChoose, selected }: { kind: MediaKind; store: Studio; onChoose: (v: StudioItem) => void; selected?: string }) {
    const items = useStore(store, (s) => s[kind]);
    const recent = useMemo(() => items.filter((v) => v.url || v.status === "生成中").slice(0, 16), [items]);
    if (!recent.length) return null;
    return (
        <div className="flex gap-2 overflow-x-auto p-1">
            {recent.map((item) => (
                <button key={item.id} type="button" disabled={!item.url} title={item.prompt} aria-label={item.prompt || "预览作品"} onClick={() => onChoose(item)}
                    className={cn("grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl bg-muted text-xs", selected === item.id && "ring-2 ring-foreground ring-offset-2 ring-offset-background")}>
                    {!item.url ? "生成中" : kind === "image" ? <img alt="" src={item.url} className="size-full object-cover" /> : <video muted preload="metadata" src={item.url} className="size-full object-cover" />}
                </button>
            ))}
        </div>
    );
}
