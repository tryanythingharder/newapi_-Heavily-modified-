"use client";

import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { App, Empty, Segmented } from "antd";
import { useStore } from "zustand";
import { Download, Frame, Heart, ImageIcon, LoaderCircle, Video } from "lucide-react";

import { useCreateMediaProject } from "@/app/(user)/canvas/use-create-media-project";
import { downloadRemoteMedia } from "@/services/file-storage";
import { useAssetStore } from "@/stores/use-asset-store";
import { Composer } from "../composer";
import { createStudio, type MediaKind, type StudioItem } from "../store";

export default function WorkbenchPage() {
    return <Suspense fallback={<div className="grid h-full place-items-center"><LoaderCircle className="size-5 animate-spin text-muted-foreground" /></div>}><Workbench /></Suspense>;
}

function Workbench() {
    const params = useSearchParams();
    const requested = params.get("mode");
    const [kind, setKind] = useState<MediaKind>(requested === "video" ? "video" : "image");
    // 每个创作台实例绑定当次账号，切换账号时由上层布局重新挂载。
    const store = useMemo(() => createStudio(), []);
    const items = useStore(store, (state) => state[kind]);
    const workId = params.get("workId") || undefined;
    const [picked, setPicked] = useState<string | undefined>(workId);
    const selected = items.find((item) => item.id === picked) || items.find((item) => item.url);
    return (
        <main className="flex h-full min-h-0 flex-col overflow-hidden bg-background text-foreground lg:flex-row">
            <section className="thin-scrollbar min-h-0 w-full shrink-0 overflow-y-auto border-b border-foreground/10 p-4 lg:w-[440px] lg:border-b-0 lg:border-r">
                <Segmented block value={kind} onChange={(value) => setKind(value as MediaKind)}
                    options={[{ value: "image", label: <span className="inline-flex items-center gap-2"><ImageIcon className="size-4" />图像</span> }, { value: "video", label: <span className="inline-flex items-center gap-2"><Video className="size-4" />视频</span> }]} />
                <div className="mt-4"><Composer kind={kind} store={store} /></div>
            </section>
            <section className="flex min-h-0 min-w-0 flex-1 flex-col">
                <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-muted/30 p-4">
                    {selected?.url ? <Preview item={selected} kind={kind} /> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={items.length ? "选择左侧历史作品预览" : "生成后会在这里显示"} />}
                </div>
                <div className="thin-scrollbar flex shrink-0 gap-2 overflow-x-auto border-t border-foreground/10 p-3">
                    {items.filter((item) => item.url).slice(0, 40).map((item) => (
                        <button key={item.id} type="button" onClick={() => setPicked(item.id)} title={item.prompt}
                            className={"size-16 shrink-0 overflow-hidden rounded-xl bg-muted transition " + (selected?.id === item.id ? "ring-2 ring-foreground ring-offset-2 ring-offset-background" : "opacity-80 hover:opacity-100")}>
                            {kind === "image" ? <img src={item.url} alt={item.prompt || "作品"} className="size-full object-cover" /> : <video src={item.url} muted preload="metadata" className="size-full object-cover" />}
                        </button>
                    ))}
                    {!items.some((item) => item.url) && <p className="px-1 py-3 text-xs text-muted-foreground">还没有可预览的作品</p>}
                </div>
            </section>
        </main>
    );
}

function Preview({ item, kind }: { item: StudioItem; kind: MediaKind }) {
    const { message } = App.useApp();
    const createMediaProject = useCreateMediaProject();
    const addAsset = useAssetStore((state) => state.addAsset);
    return (
        <figure className="flex min-h-0 w-full flex-col items-center gap-3">
            <div className="grid min-h-0 flex-1 place-items-center overflow-hidden">
                {kind === "image" ? <img src={item.url} alt={item.prompt || "作品"} className="max-h-[62vh] max-w-full rounded-2xl object-contain" />
                    : <video src={item.url} controls className="max-h-[62vh] max-w-full rounded-2xl" />}
            </div>
            <figcaption className="w-full max-w-2xl">
                <p className="line-clamp-2 text-sm leading-6">{item.prompt || "无提示词"}</p>
                <p className="mt-1 text-xs text-muted-foreground">{item.model} · {new Date(item.createdAt).toLocaleString()}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                    <button type="button" className="inline-flex items-center gap-1.5 rounded-lg border border-foreground/10 px-2.5 py-1.5 text-xs transition hover:bg-muted"
                        onClick={() => void downloadRemoteMedia(item.url).catch(() => message.error("下载失败"))}><Download className="size-3.5" />下载</button>
                    <button type="button" className="inline-flex items-center gap-1.5 rounded-lg border border-foreground/10 px-2.5 py-1.5 text-xs transition hover:bg-muted"
                        onClick={() => void createMediaProject({ url: item.url, kind, prompt: item.prompt, model: item.model }).catch(() => message.error("带入画布失败"))}><Frame className="size-3.5" />带入画布</button>
                    <button type="button" className="inline-flex items-center gap-1.5 rounded-lg border border-foreground/10 px-2.5 py-1.5 text-xs transition hover:bg-muted"
                        onClick={() => {
                            const mimeType = item.mimeType || (kind === "image" ? "image/png" : "video/mp4");
                            addAsset(kind === "image"
                                ? { kind, title: item.prompt || "作品", coverUrl: item.url, tags: [], data: { dataUrl: item.url, storageKey: item.storageKey, width: item.width || 0, height: item.height || 0, bytes: 0, mimeType } }
                                : { kind: "video", title: item.prompt || "作品", coverUrl: item.url, tags: [], data: { url: item.url, storageKey: item.storageKey, width: item.width || 0, height: item.height || 0, bytes: 0, mimeType } });
                            message.success("已加入素材");
                        }}><Heart className="size-3.5" />加入素材</button>
                </div>
            </figcaption>
        </figure>
    );
}
