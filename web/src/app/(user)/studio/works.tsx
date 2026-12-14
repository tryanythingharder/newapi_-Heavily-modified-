"use client";

import localforage from "localforage";
import { useEffect, useMemo, useState } from "react";
import { App, Button, Empty, Image, Segmented, Tag, Tooltip } from "antd";
import { Download, FolderPlus, Frame, ImagePlus, LoaderCircle, RefreshCw, Trash2 } from "lucide-react";
import { saveAs } from "file-saver";

import { createPageHistoryStorage, usePageHistoryScope } from "@/components/workflows/page-history-storage";
import { useCreateMediaProject } from "@/app/(user)/canvas/use-create-media-project";
import { useAssetStore } from "@/stores/use-asset-store";
import { useCanvasStore } from "@/app/(user)/canvas/stores/use-canvas-store";
import type { MediaKind, StudioItem } from "./store";

const imageDriver = localforage.createInstance({ name: "infinite-canvas", storeName: "image_generation_logs" });
const videoDriver = localforage.createInstance({ name: "infinite-canvas", storeName: "video_generation_logs" });

type RawLog = {
    id?: string; createdAt?: number; prompt?: string; model?: string; status?: string; errors?: string[]; error?: string;
    images?: { id?: string; dataUrl?: string; storageKey?: string; width?: number; height?: number; mimeType?: string }[];
    video?: { url?: string; storageKey?: string; width?: number; height?: number; mimeType?: string };
};

function toItems(kind: MediaKind, logs: RawLog[]): StudioItem[] {
    return logs.flatMap((log) => {
        const base = { logId: log.id, kind, prompt: log.prompt || "", model: log.model || "", createdAt: Number(log.createdAt) || 0, status: log.status || "", error: log.error || log.errors?.[0] };
        if (kind === "image") {
            return (log.images || []).flatMap((image, index) => image.dataUrl ? [{
                ...base, ...image, url: image.dataUrl, id: "image:" + (log.id || index) + ":" + (image.id || index),
            }] : []);
        }
        const url = log.video?.url || "";
        return url ? [{ ...base, ...log.video, url, id: "video:" + (log.id || "") }] : [];
    }).filter((item) => item.url);
}

/** 作品库读取各工作台已经持久化的生成记录，与工作台共用同一份账号作用域数据。 */
export function StudioWorks({ initialKind = "all", compact = false }: { initialKind?: MediaKind | "all"; compact?: boolean }) {
    const { message } = App.useApp();
    const { session, active } = usePageHistoryScope();
    const [kind, setKind] = useState<MediaKind | "all">(initialKind);
    const [items, setItems] = useState<StudioItem[] | null>(null);
    const [saving, setSaving] = useState("");
    const createMediaProject = useCreateMediaProject();
    const addAsset = useAssetStore((state) => state.addAsset);

    const load = useMemo(() => async () => {
        const read = async (driver: typeof imageDriver) => {
            const storage = createPageHistoryStorage(driver, session.accountKey, active);
            const logs: RawLog[] = [];
            await storage.iterate<RawLog, void>((value) => { if (value) logs.push(value); });
            return logs;
        };
        const [images, videos] = await Promise.all([read(imageDriver), read(videoDriver)]);
        if (!active()) return;
        setItems([...toItems("image", images), ...toItems("video", videos)].sort((a, b) => b.createdAt - a.createdAt));
    }, [session.accountKey, active]);

    useEffect(() => {
        if (items === null) void load();
    }, [items, load]);

    if (items === null) {
        return <div className="flex min-h-40 items-center justify-center text-sm text-stone-500"><LoaderCircle className="mr-2 size-4 animate-spin" />正在读取作品…</div>;
    }

    const filtered = items.filter((item) => kind === "all" || item.kind === kind);
    const download = async (item: StudioItem) => {
        try {
            const response = await fetch(item.url);
            if (!response.ok) throw new Error("读取作品失败");
            saveAs(await response.blob(), (item.prompt.slice(0, 24) || "作品") + (item.kind === "video" ? ".mp4" : ".png"));
        } catch (error) {
            message.error(error instanceof Error ? error.message : "下载失败");
        }
    };
    const saveToAssets = async (item: StudioItem) => {
        setSaving(item.id);
        try {
            const blob = await (await fetch(item.url)).blob();
            addAsset({ kind: item.kind, title: item.prompt.slice(0, 32) || "生成作品", coverUrl: item.url, tags: [], source: "studio",
                data: item.kind === "image"
                    ? { dataUrl: item.url, storageKey: item.storageKey, width: item.width || 0, height: item.height || 0, bytes: blob.size, mimeType: item.mimeType || blob.type || "image/png" }
                    : { url: item.url, storageKey: item.storageKey, width: item.width || 0, height: item.height || 0, bytes: blob.size, mimeType: item.mimeType || blob.type || "video/mp4" } });
            message.success("已加入作品库");
        } catch (error) {
            message.error(error instanceof Error ? error.message : "收藏失败");
        } finally {
            setSaving("");
        }
    };
    const toCanvas = async (item: StudioItem) => {
        try {
            await createMediaProject({ url: item.url, kind: item.kind, prompt: item.prompt, model: item.model });
        } catch (error) {
            message.error(error instanceof Error ? error.message : "发送到画布失败");
        }
    };
    const studioLink = (item: StudioItem, mode: "video" | "image", extra = "") =>
        "/studio?mode=" + mode + "&prompt=" + encodeURIComponent(item.prompt) + "&image=" + encodeURIComponent(item.url) + extra;

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <Segmented size="small" value={kind} onChange={(value) => setKind(value as MediaKind | "all")}
                    options={[{ value: "all", label: "全部" }, { value: "image", label: "图片" }, { value: "video", label: "视频" }]} />
                <div className="flex items-center gap-2 text-xs text-stone-500">
                    <span>共 {filtered.length} 件</span>
                    <Button size="small" type="text" icon={<RefreshCw className="size-3.5" />} onClick={() => { setItems(null); void load(); }}>刷新</Button>
                    <Button size="small" type="text" href="/assets">我的素材</Button>
                </div>
            </div>
            {!filtered.length ? <Empty description="还没有生成作品，先去创作一个吧" /> : (
                <div className={"grid gap-3 " + (compact ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-6" : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4")}>
                    {filtered.slice(0, compact ? 12 : 200).map((item) => (
                        <figure key={item.id} className="group overflow-hidden rounded-2xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-white/5">
                            <div className="relative aspect-square bg-stone-100 dark:bg-stone-900">
                                {item.kind === "image"
                                    ? <Image src={item.url} alt={item.prompt} className="size-full object-cover" preview={{ mask: "查看" }} />
                                    : <video src={item.url} className="size-full object-cover" controls preload="metadata" />}
                                <Tag className="!absolute left-2 top-2 !m-0 !text-[10px]" color={item.kind === "video" ? "geekblue" : "default"}>{item.kind === "video" ? "视频" : "图片"}</Tag>
                            </div>
                            <figcaption className="space-y-1 p-2">
                                <p className="line-clamp-2 text-xs text-stone-600 dark:text-stone-300" title={item.prompt}>{item.prompt || "未填写提示词"}</p>
                                <p className="truncate text-[11px] text-stone-400">{item.model}{item.status && item.status !== "成功" ? " · " + item.status : ""}</p>
                                <div className="flex flex-wrap items-center gap-0.5 pt-0.5">
                                    <Tooltip title="下载"><Button size="small" type="text" icon={<Download className="size-3.5" />} onClick={() => void download(item)} /></Tooltip>
                                    <Tooltip title="收藏到作品库"><Button size="small" type="text" loading={saving === item.id} icon={<FolderPlus className="size-3.5" />} onClick={() => void saveToAssets(item)} /></Tooltip>
                                    <Tooltip title="发送到画布"><Button size="small" type="text" icon={<Frame className="size-3.5" />} onClick={() => void toCanvas(item)} /></Tooltip>
                                    {item.kind === "image" ? (
                                        <>
                                            <Tooltip title="生成视频"><Button size="small" type="text" icon={<ImagePlus className="size-3.5" />} href={studioLink(item, "video")} /></Tooltip>
                                            <Tooltip title="继续编辑"><Button size="small" type="text" icon={<RefreshCw className="size-3.5" />} href={studioLink(item, "image", "&mask=1")} /></Tooltip>
                                        </>
                                    ) : null}
                                </div>
                            </figcaption>
                        </figure>
                    ))}
                </div>
            )}
        </div>
    );
}

export default function StudioWorksPage() {
    return <main className="mx-auto w-full max-w-7xl space-y-4 px-4 py-6"><h1 className="text-2xl font-semibold">作品库</h1><StudioWorks /></main>;
}
