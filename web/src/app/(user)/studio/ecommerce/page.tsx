"use client";

import { useToast } from "../ui";
import { Download, ImagePlus, LoaderCircle, Sparkles, Trash2, Upload, Video } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { createPageHistoryStorage, usePageHistoryScope } from "@/components/workflows/page-history-storage";
import { ModelPicker } from "@/components/model-picker";
import { useCreateMediaProject } from "@/app/(user)/canvas/use-create-media-project";
import { imageSizeOptions } from "@/components/image-settings-panel";
import { useConfigStore, useEffectiveConfig } from "@/stores/use-config-store";
import { useUserStore } from "@/stores/use-user-store";
import { uploadImage } from "@/services/image-storage";
import { batchCanvasImageTaskStatus, createCanvasImageEditingTask, type CanvasImageTask } from "@/services/api/image";
import { downloadRemoteMedia } from "@/services/file-storage";
import localforage from "localforage";
import { nanoid } from "nanoid";
import type { ReferenceImage } from "@/types/image";
import { StudioPrice } from "../price";

// 与图片工作台共用同一作品库，账号隔离由 usePageHistoryScope 保证。
const imageLogDriver = localforage.createInstance({ name: "infinite-canvas", storeName: "image_generation_logs" });

type Shot = { id: string; dataUrl: string; storageKey: string; width: number; height: number; name: string };

function referencesCount(...shots: (Shot | undefined)[]) {
    return shots.filter(Boolean).length;
}

const STEPS = [
    { key: "garment", index: 1, title: "衣服白底图", hint: "平铺拍一张，白底、无褶皱遮挡" },
    { key: "model", index: 2, title: "模特图", hint: "要保留的模特本人照片" },
    { key: "background", index: 3, title: "指定背景", hint: "可选：上传背景图，或在下面写一句描述" },
] as const;

export default function EcommercePage() {
    const toast = useToast();
    const { session, active } = usePageHistoryScope();
    const token = useUserStore((state) => state.token);
    const config = useConfigStore((state) => state.config);
    const updateConfig = useConfigStore((state) => state.updateConfig);
    const effective = useEffectiveConfig();
    const createMediaProject = useCreateMediaProject();
    const logStore = useMemo(() => createPageHistoryStorage(imageLogDriver, session.accountKey, active), [session, active]);

    const [shots, setShots] = useState<Record<string, Shot | undefined>>({});
    const [background, setBackground] = useState("");
    const [extra, setExtra] = useState("");
    const [size, setSize] = useState("auto");
    const [busy, setBusy] = useState(false);
    const [stage, setStage] = useState("");
    const [results, setResults] = useState<{ id: string; url: string; storageKey?: string; taskId?: string }[]>([]);
    const mounted = useRef(true);
    useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

    const model = effective.imageModel || effective.model;
    const garment = shots.garment;
    const modelShot = shots.model;
    const backgroundShot = shots.background;
    const ready = Boolean(garment && modelShot && !busy);

    // 参考图按固定顺序提交：1 衣服、2 模特、3 背景。提示词逐条对应，实测这样才能让模型照做。
    const prompt = useMemo(() => {
        const scene = background.trim()
            || (backgroundShot ? "换成图3的室内影棚，左侧窗户侧光，浅木地板" : "简洁的纯色影棚背景");
        return [
            referencesCount(garment, modelShot, backgroundShot) === 3
                ? "图1是一件商品衣服的白底图，图2是模特本人，图3是目标背景。"
                : backgroundShot ? "图1是商品衣服的白底图，图2是模特本人，图3是空背景。" : "图1是商品衣服的白底图，图2是模特本人。",
            "把图2人物身上的原有服装换成图1这件衣服：领型、纽扣数量和位置、口袋、袖口、颜色和长度必须与图1完全一致，不要改动图案或面料。",
            "保留图2人物同一张脸、发型、肤色、身材比例和站姿，不要换人，不要把人物重新生成成另一个人。",
            `背景：${scene}。`,
            extra.trim(),
            "全身服装商业摄影，布料纹理清晰，画面干净，不要出现文字、水印或品牌标志。",
        ].filter(Boolean).join("\n");
    }, [background, backgroundShot, extra, garment, modelShot]);

    const addShot = useCallback(async (key: string, file: File) => {
        try {
            setStage("正在保存图片…");
            const image = await uploadImage(file, { localOnly: true });
            if (!mounted.current) return;
            setShots((value) => ({ ...value, [key]: { id: nanoid(), dataUrl: image.url, storageKey: image.storageKey, width: image.width, height: image.height, name: file.name } }));
        } catch {
            if (mounted.current) toast("图片未能保存到本地，请换一张或检查空间", "error");
        } finally {
            if (mounted.current) setStage("");
        }
    }, [toast]);

    const references = useCallback((): ReferenceImage[] => {
        return [garment, modelShot, backgroundShot].filter((shot): shot is Shot => Boolean(shot)).map((shot) => ({
            id: shot.id, name: shot.name || "reference.png", type: "image/png", dataUrl: shot.dataUrl, storageKey: shot.storageKey, source: "upload", temporary: false,
        }));
    }, [garment, modelShot, backgroundShot]);

    const persist = useCallback(async (task: CanvasImageTask, urls: string[], key?: string) => {
        const now = Date.now();
        const log = {
            id: nanoid(), createdAt: now, title: "电商生图 · " + prompt.slice(0, 18), prompt, time: new Date(now).toLocaleString(),
            model, config: { channelMode: "local", model, imageModel: model, activeChannelId: key || "", imageChannelId: key || "",
                quality: effective.quality || "auto", size: effective.size || "auto", count: "1", apiMode: effective.apiMode,
                streamImages: false, streamPartialImages: false, responseFormatB64Json: false, codexCli: false },
            references: references(), durationMs: 0, successCount: urls.length, failCount: 0, imageCount: urls.length,
            size: effective.size || "auto", quality: effective.quality || "auto", status: "成功",
            images: urls.map((url, index) => ({ id: nanoid(), dataUrl: url, storageKey: index === 0 ? task.storageKey : undefined, durationMs: 0,
                width: task.width || 0, height: task.height || 0, bytes: task.bytes || 0, mimeType: task.mimeType || "image/png" })),
            thumbnails: [], errors: [], categoryIds: [], task,
        };
        if (active()) await logStore.setItem(log.id, log);
    }, [prompt, model, effective, references, active, logStore]);

    async function generate() {
        if (!garment || !modelShot) { toast("请先上传衣服白底图和模特图", "error"); return; }
        setBusy(true);
        setStage("正在提交任务…");
        try {
            const refs = references();
            const task = await createCanvasImageEditingTask({ ...effective, count: "1", size }, prompt, refs, { source: "ecommerce", sourceId: nanoid() });
            if (!mounted.current) return;
            let current = task;
            const started = Date.now();
            while (mounted.current && Date.now() - started < 6 * 60 * 1000) {
                const urls = [...new Set([...(current.image_urls || []), current.image_url || current.url || ""].filter(Boolean))];
                if (["completed", "complete", "done", "succeeded", "success"].includes((current.status || "").toLowerCase()) && urls.length) {
                    setResults((value) => [{ id: current.id, url: urls[0], storageKey: current.storageKey, taskId: current.id }, ...value]);
                    setStage("");
                    await persist(current, urls, config.imageChannelId);
                    if (mounted.current) { toast("已生成，并已存入作品库", "success"); setShots({}); setExtra(""); setBackground(""); }
                    return;
                }
                if (["failed", "failure", "error", "cancelled", "canceled"].includes((current.status || "").toLowerCase())) {
                    throw new Error(typeof current.error === "string" ? current.error : "生成失败");
                }
                setStage("正在生成模特图…");
                await new Promise((resolve) => setTimeout(resolve, 5000));
                if (!mounted.current) return;
                const [next] = await batchCanvasImageTaskStatus(effective, [current], undefined).catch(() => [current]);
                current = next || current;
            }
            throw new Error("等待超时，请到作品库或任务列表确认结果，避免重复提交");
        } catch (error) {
            if (mounted.current) toast(error instanceof Error ? error.message : "生成失败", "error");
        } finally {
            if (mounted.current) { setBusy(false); setStage(""); }
        }
    }

    return (
        <main className="h-full overflow-y-auto bg-background text-foreground">
            <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 pb-16 pt-8 sm:px-8">
                <header>
                    <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">电商生图</h1>
                    <p className="mt-2 text-sm leading-6 text-muted-foreground">上传你拍的衣服白底图，再给一张模特图和想要的背景，直接出这张衣服的模特图。衣服款式、图案和面料保持原样，模特本人不变。</p>
                </header>

                <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
                    <section className="order-2 space-y-4 lg:order-1">
                        <div className="rounded-3xl border border-foreground/10 bg-card/50 p-4 sm:p-5">
                            <div className="flex items-center justify-between gap-2">
                                <h2 className="text-sm font-medium">三步出图</h2>
                                <span className="text-xs text-muted-foreground">第 1、2 步必填</span>
                            </div>
                            <div className="mt-3 grid gap-3 sm:grid-cols-3">
                                {STEPS.map((step) => (
                                    <Slot key={step.key} step={step} shot={shots[step.key]} disabled={busy}
                                        onPick={(file) => void addShot(step.key, file)}
                                        onClear={() => setShots((value) => ({ ...value, [step.key]: undefined }))} />
                                ))}
                            </div>

                            <div className="mt-4 grid gap-3">
                                <label className="block min-w-0">
                                    <span className="text-sm font-medium">{backgroundShot ? "背景补充说明（可选）" : "背景描述"}</span>
                                    <textarea value={background} onChange={(event) => setBackground(event.target.value)} rows={2}
                                        placeholder="例如：米白色水泥墙的室内影棚，午后侧光；或：城市街头傍晚，虚化霓虹"
                                        className="mt-1.5 block w-full min-w-0 resize-none rounded-xl border border-foreground/10 bg-background px-3 py-2 text-sm leading-6 outline-none transition focus:border-foreground/30 placeholder:text-muted-foreground/70" />
                                </label>
                                <label className="block min-w-0">
                                    <span className="text-sm font-medium">其他要求（可选）</span>
                                    <textarea value={extra} onChange={(event) => setExtra(event.target.value)} rows={2}
                                        placeholder="例如：全身照、正面站姿、不要配饰、突出袖口细节"
                                        className="mt-1.5 block w-full min-w-0 resize-none rounded-xl border border-foreground/10 bg-background px-3 py-2 text-sm leading-6 outline-none transition focus:border-foreground/30 placeholder:text-muted-foreground/70" />
                                </label>
                            </div>
                        </div>

                        <div className="rounded-3xl border border-foreground/10 bg-card/50 p-4 sm:p-5">
                            <div className="flex flex-wrap items-center gap-2">
                                <div className="min-w-0 basis-64">
                                    <ModelPicker config={config} value={model} capability="image" channelId={config.imageChannelId} hideChannelName
                                        onChange={(value, channelId) => { updateConfig("imageModel", value); if (channelId) updateConfig("imageChannelId", channelId); }} fullWidth />
                                </div>
                                <label className="inline-flex h-9 items-center gap-2 rounded-full border border-foreground/10 px-3 text-xs">
                                    尺寸
                                    <select className="bg-transparent text-xs outline-none" value={size} onChange={(event) => { setSize(event.target.value); updateConfig("size", event.target.value); }}>
                                        {imageSizeOptions.filter((option) => !option.label.includes("4k")).map((option) => <option key={option.value} value={option.value}>{option.value === "auto" ? "自动" : option.label}</option>)}
                                    </select>
                                </label>
                                <div className="ml-auto flex items-center gap-2">                                    <StudioPrice model={model} channelId={config.imageChannelId} kind="image" count={1} />
                                    <button type="button" disabled={!ready} onClick={() => void generate()}
                                        className="inline-flex items-center gap-2 rounded-full bg-foreground px-4 py-2 text-sm font-medium text-background transition hover:opacity-85 disabled:bg-muted disabled:text-muted-foreground">
                                        {busy ? <LoaderCircle className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
                                        {busy ? "生成中" : "生成模特图"}
                                    </button>
                                </div>
                            </div>
                            <p className="mt-2 text-xs text-muted-foreground">{stage || (ready ? "按主站公开价格预估，实际以主站结算为准" : "上传白底图和模特图后即可生成")}</p>
                        </div>
                    </section>

                    <section className="order-1 lg:order-2">
                        <div className="rounded-3xl border border-foreground/10 bg-card/50 p-4">
                            <h2 className="text-sm font-medium">结果</h2>
                            {results.length ? (
                                <div className="mt-3 space-y-3">
                                    <img src={results[0].url} alt="生成的模特图" className="w-full rounded-2xl bg-muted object-contain" />
                                    <div className="flex flex-wrap gap-2">
                                        <button type="button" className="inline-flex items-center gap-1.5 rounded-lg border border-foreground/10 px-2.5 py-1.5 text-xs transition hover:bg-muted"
                                            onClick={() => void downloadRemoteMedia(results[0].url).catch(() => toast("下载失败", "error"))}><Download className="size-3.5" />下载</button>
                                        <button type="button" className="inline-flex items-center gap-1.5 rounded-lg border border-foreground/10 px-2.5 py-1.5 text-xs transition hover:bg-muted"
                                            onClick={() => void createMediaProject({ url: results[0].url, kind: "image", prompt: "电商生图", model }).catch(() => toast("带入画布失败", "error"))}><ImagePlus className="size-3.5" />带入画布</button>
                                    </div>
                                </div>
                            ) : (
                                <div className="mt-3 grid min-h-52 place-items-center rounded-2xl border border-dashed border-foreground/15 text-sm text-muted-foreground">
                                    {busy ? <span className="inline-flex items-center gap-2"><LoaderCircle className="size-4 animate-spin" />{stage || "生成中…"}</span> : "生成的模特图会显示在这里，同时存入作品库"}
                                </div>
                            )}
                            {results.length > 1 && (
                                <div className="mt-3 flex gap-2 overflow-x-auto">
                                    {results.slice(1).map((item) => <button key={item.id} type="button" onClick={() => setResults((value) => [item, ...value.filter((entry) => entry.id !== item.id)])}
                                        className="size-14 shrink-0 overflow-hidden rounded-lg bg-muted"><img src={item.url} alt="" className="size-full object-cover" /></button>)}
                                </div>
                            )}
                        </div>
                    </section>
                </div>
            </div>
        </main>
    );
}

function Slot({ step, shot, disabled, onPick, onClear }: { step: typeof STEPS[number]; shot?: Shot; disabled: boolean; onPick: (file: File) => void; onClear: () => void }) {
    const input = useRef<HTMLInputElement>(null);
    return (
        <div className="flex flex-col">
            <div className="mb-1.5 flex items-center gap-1.5 text-xs">
                <span className="grid size-4 place-items-center rounded-full bg-foreground text-[10px] font-medium text-background">{step.index}</span>
                <span className="font-medium">{step.title}</span>
                {shot && <button type="button" aria-label={"移除" + step.title} title="移除" onClick={onClear} className="ml-auto text-muted-foreground transition hover:text-foreground"><Trash2 className="size-3.5" /></button>}
            </div>
            <button type="button" disabled={disabled} onClick={() => input.current?.click()}
                className={"group relative grid aspect-[3/4] place-items-center overflow-hidden rounded-xl border text-xs transition " + (shot ? "border-foreground/15 bg-muted" : "border-dashed border-foreground/20 hover:border-foreground/40")}>
                {shot ? <img src={shot.dataUrl} alt={step.title} className="size-full object-contain" />
                    : <span className="flex flex-col items-center gap-1.5 px-2 text-center text-muted-foreground"><Upload className="size-4" /><span className="leading-4">{step.hint}</span></span>}
            </button>
            <input ref={input} hidden type="file" accept="image/*" onChange={(event) => { const file = event.target.files?.[0]; if (file) onPick(file); event.target.value = ""; }} />
        </div>
    );
}
