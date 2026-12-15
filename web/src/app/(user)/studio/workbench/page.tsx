"use client";

import { ArrowUp, Download, ImageIcon, ImagePlus, LoaderCircle, Play, Sparkles, Video, X } from "lucide-react";
import { useRef, useState } from "react";

import { ModelPicker } from "@/components/model-picker";
import { downloadRemoteMedia } from "@/services/file-storage";
import { uploadImage } from "@/services/image-storage";
import { useConfigStore, useEffectiveConfig } from "@/stores/use-config-store";
import type { ReferenceImage } from "@/types/image";
import { useGenerator, type GenResult } from "../engine";
import { StudioPrice } from "../price";
import { cn, useToast } from "../ui";

const RATIOS = [
    { value: "1024x1024", label: "1:1", w: 24, h: 24 },
    { value: "1024x1536", label: "2:3", w: 18, h: 26 },
    { value: "1536x1024", label: "3:2", w: 26, h: 18 },
    { value: "768x1024", label: "3:4", w: 20, h: 26 },
    { value: "1024x768", label: "4:3", w: 26, h: 20 },
    { value: "1080x1920", label: "9:16", w: 16, h: 28 },
    { value: "1920x1080", label: "16:9", w: 28, h: 16 },
    { value: "1568x672", label: "21:9", w: 30, h: 13 },
];
const VIDEO_SIZES = [
    { value: "1280x720", label: "16:9 720p", w: 28, h: 16 },
    { value: "720x1280", label: "9:16 720p", w: 16, h: 28 },
    { value: "1024x1024", label: "1:1", w: 24, h: 24 },
    { value: "1920x1080", label: "16:9 1080p", w: 28, h: 16 },
];
const QUALITIES = [{ value: "low", label: "1K" }, { value: "medium", label: "2K" }, { value: "high", label: "4K" }, { value: "auto", label: "自动" }];

export default function WorkbenchPage() {
    const toast = useToast();
    const config = useConfigStore((s) => s.config);
    const updateConfig = useConfigStore((s) => s.updateConfig);
    const effective = useEffectiveConfig();
    const [kind, setKind] = useState<"image" | "video">("image");
    const { busy, progress, error, results, submit } = useGenerator(kind);
    const [prompt, setPrompt] = useState("");
    const [refs, setRefs] = useState<ReferenceImage[]>([]);
    const [selected, setSelected] = useState<GenResult | null>(null);
    const file = useRef<HTMLInputElement>(null);

    const model = kind === "image" ? effective.imageModel || effective.model : effective.videoModel;
    const channelId = kind === "image" ? config.imageChannelId : config.videoChannelId;
    const size = kind === "image" ? config.size : config.videoSize;

    async function addFiles(files: FileList | null) {
        if (!files?.length) return;
        for (const item of Array.from(files).slice(0, 4 - refs.length)) {
            if (!item.type.startsWith("image/")) { toast("只支持图片参考", "error"); continue; }
            try {
                const stored = await uploadImage(item, { localOnly: true });
                setRefs((v) => [...v, { id: stored.storageKey, name: item.name, type: item.type, dataUrl: stored.url, storageKey: stored.storageKey }]);
            } catch { toast("参考图保存失败", "error"); }
        }
    }

    async function run() {
        const text = prompt.trim();
        if (!text || busy) return;
        const added = await submit(text, refs);
        if (!added) return;
        setPrompt(""); setRefs([]); setSelected(added);
    }

    return (
        <main className="flex h-full min-h-0 flex-col overflow-hidden bg-background text-foreground lg:flex-row">
            <aside className="thin-scrollbar flex min-h-0 w-full shrink-0 flex-col gap-4 overflow-y-auto border-b border-foreground/10 p-4 lg:w-[360px] lg:border-b-0 lg:border-r">
                <div className="grid grid-cols-2 gap-1 rounded-xl border border-foreground/10 bg-muted/50 p-1">
                    {([["video", "视频生成", Video], ["image", "图片生成", ImageIcon]] as const).map(([value, label, Icon]) => (
                        <button key={value} type="button" onClick={() => { setKind(value); setSelected(null); }}
                            className={cn("inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm transition", kind === value ? "bg-background font-medium shadow-sm" : "text-muted-foreground hover:text-foreground")}>
                            <Icon className="size-4" />{label}
                        </button>
                    ))}
                </div>

                <div>
                    <div className="mb-1.5 flex items-center justify-between text-xs"><span className="font-medium">模型</span><span className="text-muted-foreground">按主站公开价预估</span></div>
                    <ModelPicker config={config} value={model} capability={kind} channelId={channelId} hideChannelName
                        onChange={(value, next) => { updateConfig(kind === "image" ? "imageModel" : "videoModel", value); if (next) updateConfig(kind === "image" ? "imageChannelId" : "videoChannelId", next); }} fullWidth />
                </div>

                <div>
                    <div className="mb-1.5 text-xs font-medium">画幅</div>
                    <div className="grid grid-cols-4 gap-2">
                        {(kind === "image" ? RATIOS : VIDEO_SIZES).map((item) => (
                            <button key={item.value} type="button" title={item.label} onClick={() => updateConfig(kind === "image" ? "size" : "videoSize", item.value)}
                                className={cn("flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border text-[11px] transition",
                                    size === item.value ? "border-foreground/60 bg-muted text-foreground" : "border-foreground/10 text-muted-foreground hover:border-foreground/30")}>
                                <span className="rounded-[3px] border border-current opacity-70" style={{ width: item.w, height: item.h }} />
                                {item.label}
                            </button>
                        ))}
                    </div>
                </div>

                <div>
                    <div className="mb-1.5 text-xs font-medium">{kind === "image" ? "清晰度" : "分辨率"}</div>
                    <div className="flex flex-wrap gap-2">
                        {(kind === "image" ? QUALITIES : [{ value: "480", label: "480p" }, { value: "720", label: "720p" }, { value: "1080", label: "1080p" }]).map((q) => (
                            <button key={q.value} type="button" onClick={() => updateConfig(kind === "image" ? "quality" : "vquality", q.value)}
                                className={cn("rounded-lg border px-3 py-1.5 text-xs transition", (kind === "image" ? config.quality : config.vquality) === q.value ? "border-foreground/60 bg-muted text-foreground" : "border-foreground/10 text-muted-foreground hover:border-foreground/30")}>
                                {q.label}
                            </button>
                        ))}
                    </div>
                </div>

                {kind === "image" ? (
                    <div className="flex items-center justify-between text-xs">
                        <span className="font-medium">生成数量</span>
                        <div className="inline-flex items-center gap-2">
                            <button type="button" aria-label="减少数量" onClick={() => updateConfig("count", String(Math.max(1, Number(config.count) - 1)))} className="grid size-7 place-items-center rounded-full border border-foreground/10">−</button>
                            <span className="w-6 text-center tabular-nums">{Math.max(1, Number(config.count) || 1)}</span>
                            <button type="button" aria-label="增加数量" onClick={() => updateConfig("count", String(Math.min(10, (Number(config.count) || 1) + 1)))} className="grid size-7 place-items-center rounded-full border border-foreground/10">+</button>
                        </div>
                    </div>
                ) : (
                    <label className="block text-xs">
                        <span className="mb-1.5 flex justify-between"><span className="font-medium">视频时长</span><span className="text-muted-foreground">{config.videoSeconds} 秒</span></span>
                        <input type="range" min={4} max={15} value={Number(config.videoSeconds) || 5} onChange={(e) => updateConfig("videoSeconds", e.target.value)} className="w-full accent-foreground" />
                    </label>
                )}

                <div className="mt-auto flex items-center justify-between rounded-xl border border-foreground/10 px-3 py-2.5 text-xs">
                    <span className="text-muted-foreground">预计消耗</span>
                    <StudioPrice model={model} channelId={channelId} kind={kind} count={Math.max(1, Number(config.count) || 1)} seconds={Number(config.videoSeconds) || undefined} resolution={kind === "video" ? config.vquality : undefined} />
                </div>
            </aside>

            <section className="flex min-h-0 min-w-0 flex-1 flex-col">
                <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-muted/30 p-4">
                    {selected?.url ? (
                        <figure className="flex min-h-0 w-full flex-col items-center gap-3">
                            {kind === "image"
                                ? <img src={selected.url} alt={selected.prompt} className="max-h-[58vh] max-w-full rounded-2xl object-contain" />
                                : <video src={selected.url} controls className="max-h-[58vh] max-w-full rounded-2xl" />}
                            <figcaption className="w-full max-w-2xl">
                                <p className="line-clamp-2 text-sm leading-6">{selected.prompt}</p>
                                <div className="mt-2 flex flex-wrap gap-2">
                                    <button type="button" className="inline-flex items-center gap-1.5 rounded-full border border-foreground/15 px-3 py-1.5 text-xs transition hover:bg-muted"
                                        onClick={() => void downloadRemoteMedia(selected.url).catch(() => toast("下载失败", "error"))}><Download className="size-3.5" />下载</button>
                                </div>
                            </figcaption>
                        </figure>
                    ) : (
                        <div className="flex flex-col items-center gap-2 text-center text-sm text-muted-foreground">
                            {busy ? <><LoaderCircle className="size-6 animate-spin" /><span>{progress > 0 ? "生成中 " + progress + "%" : "生成中…"}</span></> : <><Sparkles className="size-6 opacity-60" /><span>{kind === "image" ? "图片画布已就绪" : "视频画布已就绪"}，生成结果会显示在这里</span></>}
                        </div>
                    )}
                </div>

                <div className="shrink-0 border-t border-foreground/10 p-3">
                    {refs.length > 0 && (
                        <div className="mb-2 flex flex-wrap gap-2">
                            {refs.map((item) => (
                                <span key={item.id} className="relative size-12 overflow-hidden rounded-lg border border-foreground/10">
                                    <img src={item.dataUrl} alt="" className="size-full object-cover" />
                                    <button type="button" aria-label="移除参考图" onClick={() => setRefs((v) => v.filter((r) => r.id !== item.id))} className="absolute right-0.5 top-0.5 grid size-4 place-items-center rounded-full bg-black/60 text-white"><X className="size-2.5" /></button>
                                </span>
                            ))}
                        </div>
                    )}
                    <div className="flex items-end gap-2 rounded-2xl border border-foreground/10 bg-background p-2">
                        <button type="button" aria-label="添加参考图" disabled={busy} onClick={() => file.current?.click()} className="grid size-9 shrink-0 place-items-center rounded-full border border-foreground/10 text-muted-foreground transition hover:text-foreground disabled:opacity-40"><ImagePlus className="size-4" /></button>
                        <input ref={file} hidden type="file" accept="image/*" multiple onChange={(e) => { void addFiles(e.target.files); e.target.value = ""; }} />
                        <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={2} aria-label="提示词"
                            onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); void run(); } }}
                            placeholder={kind === "image" ? "描述你想要的画面：主体、风格、构图、光线……" : "描述你想要的画面：主体、动作、场景、镜头、光线……"}
                            className="min-h-11 flex-1 resize-none bg-transparent px-1 py-1.5 text-sm leading-6 outline-none placeholder:text-muted-foreground/70" />
                        <button type="button" disabled={!prompt.trim() || busy} onClick={() => void run()}
                            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-foreground px-4 py-2 text-sm font-medium text-background transition hover:opacity-85 disabled:bg-muted disabled:text-muted-foreground">
                            {busy ? <LoaderCircle className="size-4 animate-spin" /> : <ArrowUp className="size-4" />}{kind === "image" ? "生成图片" : "生成视频"}
                        </button>
                    </div>
                    {error && <p role="status" className="mt-2 px-1 text-xs text-red-600 dark:text-red-400">{error}</p>}
                    {results.length > 0 && (
                        <div className="thin-scrollbar mt-2 flex gap-2 overflow-x-auto">
                            {results.map((item) => (
                                <button key={item.id} type="button" title={item.prompt} onClick={() => setSelected(item)}
                                    className={cn("relative size-14 shrink-0 overflow-hidden rounded-lg bg-muted", selected?.id === item.id && "ring-2 ring-foreground ring-offset-2 ring-offset-background")}>
                                    {item.kind === "image" ? <img src={item.url} alt="" className="size-full object-cover" /> : <><video src={item.url} muted preload="metadata" className="size-full object-cover" /><Play className="absolute inset-0 m-auto size-4 text-white drop-shadow" /></>}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            </section>
        </main>
    );
}
