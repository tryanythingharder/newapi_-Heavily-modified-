"use client";

import dynamic from "next/dynamic";
import { useStore } from "zustand";
import { StudioContext, type createStudio, type MediaKind, type StudioItem } from "./store";

const ImageWorkbench = dynamic(() => import("../image/image-workbench").then((m) => m.ImageWorkbench), { ssr: false, loading: () => <Skeleton /> });
const VideoWorkbench = dynamic(() => import("../video/video-workbench").then((m) => m.VideoWorkbench), { ssr: false, loading: () => <Skeleton /> });
function Skeleton() { return <div className="grid min-h-40 place-items-center text-sm text-muted-foreground">正在加载模型…</div>; }

export type Studio = ReturnType<typeof createStudio>;
export function Composer({ kind, store }: { kind: MediaKind; store: Studio }) {
    return <StudioContext.Provider value={store}>{kind === "image" ? <ImageWorkbench studio /> : <VideoWorkbench studio />}</StudioContext.Provider>;
}

export function Results({ kind, store, onChoose, selected }: { kind: MediaKind; store: Studio; onChoose: (v: StudioItem) => void; selected?: string }) {
    const items = useStore(store, (s) => s[kind]);
    const recent = items.filter((v) => v.url || v.status === "生成中").slice(0, 16);
    if (!recent.length) return null;
    return <div className="flex gap-2 overflow-x-auto p-1">{recent.map((item) => <button key={item.id} type="button" disabled={!item.url} title={item.prompt} aria-label={item.prompt || "预览作品"} onClick={() => onChoose(item)} className={"grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl bg-muted text-xs " + (selected === item.id ? "ring-2 ring-foreground ring-offset-2 ring-offset-background" : "")}>
        {!item.url ? "生成中" : kind === "image" ? <img alt="" src={item.url} className="size-full object-cover" /> : <video muted preload="metadata" src={item.url} className="size-full object-cover" />}
    </button>)}</div>;
}
