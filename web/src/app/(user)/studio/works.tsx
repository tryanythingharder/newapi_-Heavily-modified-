"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { App, Button, Empty, Modal, Segmented, theme } from "antd";
import { ArrowDownWideNarrow, ArrowUpWideNarrow, Download, FolderPlus, Frame, Heart, LoaderCircle, Play, RefreshCw } from "lucide-react";
import { saveAs } from "file-saver";
import dayjs from "dayjs";

import { usePageHistoryScope } from "@/components/workflows/page-history-storage";
import { useCreateMediaProject } from "@/app/(user)/canvas/use-create-media-project";
import { useAssetStore } from "@/stores/use-asset-store";
import { downloadRemoteMedia } from "@/services/file-storage";
import { LegacyImport } from "./legacy-import";
import { groupWorks, importWorks, loadWorks, worksStorage, type LibraryItem, type WorksFilter } from "./works-library";
import type { MediaKind } from "./store";

const filters = [
    { value: "all", label: "全部" }, { value: "image", label: "图像" },
    { value: "video", label: "视频" }, { value: "favorite", label: "收藏" },
] satisfies { value: WorksFilter; label: string }[];

export function StudioWorks({ initialKind = "all", compact = false, refreshKey = 0 }: { initialKind?: MediaKind | "all"; compact?: boolean; refreshKey?: number }) {
    const { message } = App.useApp();
    const { token } = theme.useToken();
    const router = useRouter();
    const { session, active } = usePageHistoryScope();
    const createMediaProject = useCreateMediaProject();
    const addAsset = useAssetStore((state) => state.addAsset);
    const [kind, setKind] = useState<WorksFilter>(initialKind);
    const [newestFirst, setNewestFirst] = useState(true);
    const [items, setItems] = useState<LibraryItem[]>([]);
    const [selected, setSelected] = useState("");
    const [busy, setBusy] = useState("");
    const [revision, setRevision] = useState(0);
    const [state, setState] = useState<"loading" | "ready" | "error">("loading");
    const storage = useMemo(() => worksStorage(session.accountKey, active), [session, active]);

    useEffect(() => {
        if (!active()) return;
        let cancelled = false;
        setState("loading");
        setSelected("");
        void loadWorks(session.accountKey, active).then((data) => {
            if (cancelled || !active()) return;
            setItems(data);
            setState("ready");
        }).catch(() => {
            if (!cancelled && active()) setState("error");
        });
        return () => { cancelled = true; };
    }, [session, active, refreshKey, revision]);

    const { groups, count, missing } = useMemo(() => groupWorks(items, kind, newestFirst, compact ? 12 : Infinity), [items, kind, newestFirst, compact]);
    const preview = items.find((item) => item.id === selected && item.url);
    const update = (item: LibraryItem, patch: Partial<LibraryItem>) => {
        setItems((current) => current.map((work) => work === item ? { ...work, ...patch } : work));
    };
    const edit = (item: LibraryItem, mode: MediaKind) => {
        router.push("/studio/workbench?" + new URLSearchParams({ mode, workId: item.id }));
    };
    const run = async (item: LibraryItem, action: "favorite" | "canvas" | "download" | "asset") => {
        if (busy || !active()) return;
        setBusy(action);
        try {
            if (action === "favorite") {
                await storage.setItem("favorite:" + item.id, !item.favorite);
                if (active()) update(item, { favorite: !item.favorite });
                return;
            }
            if (action === "canvas") return await createMediaProject(item);
            const blob = await downloadRemoteMedia(item.url);
            if (!active()) return;
            const mimeType = item.mimeType || blob.type || (item.kind === "image" ? "image/png" : "video/mp4");
            if (action === "download") {
                saveAs(blob, (item.prompt.slice(0, 24) || "作品") + "." + mimeType.split("/")[1]);
                return;
            }
            const data = { storageKey: item.storageKey, width: item.width || 0, height: item.height || 0, bytes: blob.size, mimeType };
            addAsset({
                kind: item.kind, title: item.prompt.slice(0, 32) || "生成作品", coverUrl: item.url, tags: [], source: "studio",
                data: item.kind === "image" ? { ...data, dataUrl: item.url } : { ...data, url: item.url },
            });
            message.success("已加入我的素材");
        } catch (error) {
            if (active()) message.error(error instanceof Error ? error.message : "操作失败，请重试");
        } finally {
            setBusy("");
        }
    };

    const badge = { background: token.colorBgElevated, color: token.colorText };
    return (
        <div className="space-y-5" style={{ color: token.colorText }}>
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                    <Segmented<WorksFilter> value={kind} onChange={setKind} options={filters} />
                    {state === "ready" && <span className="text-xs" style={{ color: token.colorTextSecondary }}>共 {count} 件</span>}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Button type="text" icon={newestFirst ? <ArrowDownWideNarrow size={16} /> : <ArrowUpWideNarrow size={16} />} onClick={() => setNewestFirst(!newestFirst)}>
                        {newestFirst ? "最新优先" : "最早优先"}
                    </Button>
                    <Button type="text" aria-label="刷新作品" icon={<RefreshCw size={15} />} onClick={() => setRevision((v) => v + 1)} />
                    {!compact && <>
                        <Link href="/assets" className="px-2 text-sm">我的素材</Link>
                        <LegacyImport onImport={async (works) => {
                            await importWorks(storage, works);
                            if (!active()) return;
                            setKind("all");
                            setRevision((v) => v + 1);
                        }} />
                    </>}
                </div>
            </div>
            {state === "loading" ? (
                <div role="status" className="flex min-h-40 items-center justify-center text-sm"><LoaderCircle className="mr-2 size-4 animate-spin" />正在读取作品…</div>
            ) : state === "error" ? <Empty description="作品读取失败，请刷新重试" /> : <>
                {missing > 0 && <p role="status" className="text-sm" style={{ color: token.colorTextSecondary }}>{missing} 条记录的原图或视频缺失，未计入作品</p>}
                {!count && <Empty description={kind === "favorite" ? "暂无可用的收藏作品" : "暂无可用作品"} />}
                {Array.from(groups, ([label, works]) => (
                    <section key={label}>
                        <h2 className="mb-3 text-sm font-medium">{label}</h2>
                        <div className={"grid gap-3 " + (compact ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-6" : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5")}>
                            {works.map((item) => (
                                <button key={item.id} type="button" className="group relative aspect-[4/3] cursor-pointer overflow-hidden rounded-xl" style={{ background: token.colorFillTertiary }}
                                    aria-label={"预览" + (item.kind === "image" ? "图像" : "视频") + " " + item.prompt} onClick={() => setSelected(item.id)}>
                                    {item.kind === "image" ? (
                                        <img src={item.url} alt={item.prompt} loading="lazy" className="size-full object-cover transition-transform motion-safe:group-hover:scale-105" onError={() => update(item, { url: "" })} />
                                    ) : <>
                                        <video src={item.url} className="size-full object-cover" muted playsInline preload="metadata" onError={() => update(item, { url: "" })} />
                                        <span style={badge} className="absolute bottom-2 left-2 rounded-full p-1.5"><Play size={13} fill="currentColor" /></span>
                                    </>}
                                    {item.favorite && <span style={badge} className="absolute right-2 top-2 rounded-full p-1.5"><Heart size={14} color={token.colorError} fill="currentColor" /></span>}
                                    {item.prompt && <span className="pointer-events-none absolute inset-x-0 bottom-0 line-clamp-2 bg-gradient-to-t from-black/70 to-transparent px-2 pb-1.5 pt-6 text-left text-[11px] leading-4 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">{item.prompt}</span>}
                                </button>
                            ))}
                        </div>
                    </section>
                ))}
                {compact && count > 12 && <Link href="/studio/works">查看全部作品</Link>}
            </>}
            <Modal open={Boolean(preview)} onCancel={() => setSelected("")} footer={null} title="作品预览" width={880} destroyOnHidden>
                {preview && <div className="space-y-3">
                    {preview.kind === "image" ? (
                        <img src={preview.url} alt={preview.prompt} className="mx-auto max-h-[56dvh] max-w-full rounded-lg object-contain" />
                    ) : <video src={preview.url} controls playsInline className="mx-auto max-h-[56dvh] w-full rounded-lg" />}
                    <div className="text-xs" style={{ color: token.colorTextSecondary }}>
                        {[preview.createdAt && dayjs(preview.createdAt).format("YYYY-MM-DD HH:mm"), preview.model, preview.favorite && preview.collection].filter(Boolean).join(" · ")}
                    </div>
                    {preview.prompt && <p className="max-h-28 overflow-y-auto whitespace-pre-wrap break-words">{preview.prompt}</p>}
                    <div className="flex flex-wrap gap-2">
                        {preview.kind === "image" ? <>
                            <Button type="primary" onClick={() => edit(preview, "image")}>继续编辑</Button>
                            <Button onClick={() => edit(preview, "video")}>生成视频</Button>
                        </> : <Button type="primary" onClick={() => edit(preview, "video")}>复用提示词</Button>}
                        <Button icon={<Frame size={15} />} loading={busy === "canvas"} onClick={() => void run(preview, "canvas")}>去画布</Button>
                        <Button icon={<FolderPlus size={15} />} loading={busy === "asset"} onClick={() => void run(preview, "asset")}>加入素材库</Button>
                        <Button icon={<Heart size={15} fill={preview.favorite ? "currentColor" : "none"} />} loading={busy === "favorite"} onClick={() => void run(preview, "favorite")}>
                            {preview.favorite ? "取消收藏" : "收藏"}
                        </Button>
                        <Button icon={<Download size={15} />} loading={busy === "download"} onClick={() => void run(preview, "download")}>下载</Button>
                    </div>
                </div>}
            </Modal>
        </div>
    );
}

export default function StudioWorksPage() {
    return (
        <main className="h-full overflow-y-auto bg-background text-foreground">
            <div className="mx-auto w-full max-w-[1440px] space-y-6 px-4 py-6 sm:px-8">
                <h1 className="text-2xl font-semibold">作品库</h1>
                <StudioWorks />
            </div>
        </main>
    );
}
