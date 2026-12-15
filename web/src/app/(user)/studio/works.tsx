"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ArrowDownWideNarrow, ArrowUpWideNarrow, Download, FolderPlus, Frame, Heart, LoaderCircle, Play, RefreshCw } from "lucide-react";
import { saveAs } from "file-saver";
import dayjs from "dayjs";

import { usePageHistoryScope } from "@/components/workflows/page-history-storage";
import { useCreateMediaProject } from "@/app/(user)/canvas/use-create-media-project";
import { useAssetStore } from "@/stores/use-asset-store";
import { downloadRemoteMedia } from "@/services/file-storage";
import { LegacyImport } from "./legacy-import";
import type { MediaKind } from "./store";
import { btn, cn, Empty, Modal, useToast } from "./ui";
import { groupWorks, importWorks, loadWorksPage, worksStorage, type LibraryItem, type WorksFilter } from "./works-library";

const filters: { value: WorksFilter; label: string }[] = [
    { value: "all", label: "全部" }, { value: "image", label: "图像" }, { value: "video", label: "视频" }, { value: "favorite", label: "收藏" },
];
const PAGE_SIZE = 30;

export function StudioWorks({ initialKind = "all", compact = false, refreshKey = 0 }: { initialKind?: MediaKind | "all"; compact?: boolean; refreshKey?: number }) {
    const toast = useToast();
    const router = useRouter();
    const { session, active } = usePageHistoryScope();
    const createMediaProject = useCreateMediaProject();
    const addAsset = useAssetStore((state) => state.addAsset);
    const [kind, setKind] = useState<WorksFilter>(initialKind);
    const [newestFirst, setNewestFirst] = useState(true);
    const [search, setSearch] = useState("");
    const [page, setPage] = useState(0);
    const [items, setItems] = useState<LibraryItem[]>([]);
    const [total, setTotal] = useState(0);
    const [counts, setCounts] = useState({ all: 0, image: 0, video: 0, favorite: 0 });
    const [selected, setSelected] = useState("");
    const [busy, setBusy] = useState("");
    const [revision, setRevision] = useState(0);
    const [state, setState] = useState<"loading" | "ready" | "error">("loading");
    const storage = useMemo(() => worksStorage(session.accountKey, active), [session, active]);

    useEffect(() => { setPage(0); }, [kind, search, newestFirst]);

    useEffect(() => {
        if (!active()) return;
        let cancelled = false;
        setState("loading");
        void loadWorksPage(session.accountKey, active, { page: compact ? 0 : page, pageSize: compact ? 12 : PAGE_SIZE, filter: kind, search, newestFirst }).then((data) => {
            if (cancelled || !active()) return;
            setItems(data.items); setTotal(data.total); setCounts(data.counts); setState("ready");
        }).catch(() => {
            if (!cancelled && active()) setState("error");
        });
        return () => { cancelled = true; };
    }, [session, active, refreshKey, revision, page, kind, search, newestFirst, compact]);

    const { groups } = useMemo(() => groupWorks(items, "all", newestFirst, Infinity), [items, newestFirst]);
    const preview = items.find((item) => item.id === selected && item.url);
    const update = (item: LibraryItem, patch: Partial<LibraryItem>) => setItems((current) => current.map((work) => work === item ? { ...work, ...patch } : work));
    const edit = (item: LibraryItem, mode: MediaKind) => router.push("/studio/workbench?" + new URLSearchParams({ mode, workId: item.id }));
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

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
            addAsset({ kind: item.kind, title: item.prompt.slice(0, 32) || "生成作品", coverUrl: item.url, tags: [], source: "studio",
                data: item.kind === "image" ? { ...data, dataUrl: item.url } : { ...data, url: item.url } });
            toast("已加入我的素材", "success");
        } catch (cause) {
            if (active()) toast(cause instanceof Error ? cause.message : "操作失败，请重试", "error");
        } finally { setBusy(""); }
    };

    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1">
                    {filters.map((f) => (
                        <button key={f.value} type="button" onClick={() => setKind(f.value)}
                            className={cn("rounded-lg px-3 py-1.5 text-sm transition", kind === f.value ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:text-foreground")}>
                            {f.label}<span className="ml-1.5 text-xs text-muted-foreground">{counts[f.value]}</span>
                        </button>
                    ))}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="搜索提示词" aria-label="搜索提示词"
                        className="h-8 w-40 rounded-full border border-foreground/10 bg-transparent px-3 text-sm outline-none placeholder:text-muted-foreground/70 focus:border-foreground/30" />
                    <button type="button" className={btn.outline} onClick={() => setNewestFirst(!newestFirst)}>
                        {newestFirst ? <ArrowDownWideNarrow className="size-3.5" /> : <ArrowUpWideNarrow className="size-3.5" />}{newestFirst ? "最新优先" : "最早优先"}
                    </button>
                    <button type="button" aria-label="刷新作品" title="刷新" className={btn.outline} onClick={() => setRevision((v) => v + 1)}><RefreshCw className="size-3.5" /></button>
                    {!compact && <Link href="/assets" className={btn.outline}>我的素材</Link>}
                    {!compact && <LegacyImport onImport={async (works) => { await importWorks(storage, works); if (!active()) return; setKind("all"); setRevision((v) => v + 1); }} />}
                </div>
            </div>

            {state === "loading" ? (
                <div role="status" className="flex min-h-40 items-center justify-center text-sm text-muted-foreground"><LoaderCircle className="mr-2 size-4 animate-spin" />正在读取作品…</div>
            ) : state === "error" ? <Empty text="作品读取失败，请刷新重试" /> : <>
                {!total && <Empty text={kind === "favorite" ? "暂无可用的收藏作品" : "暂无可用作品"} />}
                {Array.from(groups, ([label, works]) => (
                    <section key={label}>
                        <h2 className="mb-3 text-sm font-medium">{label}</h2>
                        <div className={"grid gap-3 " + (compact ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-6" : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5")}>
                            {works.map((item) => (
                                <button key={item.id} type="button" className="group relative aspect-[4/3] cursor-pointer overflow-hidden rounded-xl bg-muted"
                                    aria-label={"预览" + (item.kind === "image" ? "图像" : "视频") + " " + item.prompt} onClick={() => setSelected(item.id)}>
                                    {item.kind === "image" ? (
                                        <img src={item.url} alt={item.prompt} loading="lazy" className="size-full object-cover transition-transform motion-safe:group-hover:scale-105" onError={() => update(item, { url: "" })} />
                                    ) : <>
                                        <video src={item.url} className="size-full object-cover" muted playsInline preload="metadata" onError={() => update(item, { url: "" })} />
                                        <span className="absolute bottom-2 left-2 rounded-full bg-black/55 p-1.5 text-white"><Play className="size-3.5" fill="currentColor" /></span>
                                    </>}
                                    {item.favorite && <span className="absolute right-2 top-2 rounded-full bg-black/55 p-1.5 text-red-400"><Heart className="size-3.5" fill="currentColor" /></span>}
                                    {item.prompt && <span className="pointer-events-none absolute inset-x-0 bottom-0 line-clamp-2 bg-gradient-to-t from-black/70 to-transparent px-2 pb-1.5 pt-6 text-left text-[11px] leading-4 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">{item.prompt}</span>}
                                </button>
                            ))}
                        </div>
                    </section>
                ))}
                {compact && total > 12 && <Link href="/studio/works" className="text-sm">查看全部作品</Link>}
                {!compact && pages > 1 && (
                    <div className="flex items-center justify-center gap-3 pt-2 text-sm">
                        <button type="button" className={btn.outline} disabled={page <= 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>上一页</button>
                        <span className="text-xs text-muted-foreground">{page + 1} / {pages}</span>
                        <button type="button" className={btn.outline} disabled={page >= pages - 1} onClick={() => setPage((p) => Math.min(pages - 1, p + 1))}>下一页</button>
                    </div>
                )}
            </>}

            <Modal open={Boolean(preview)} title="作品预览" onClose={() => setSelected("")}>
                {preview && <div className="space-y-3">
                    {preview.kind === "image"
                        ? <img src={preview.url} alt={preview.prompt} className="mx-auto max-h-[56dvh] max-w-full rounded-lg object-contain" />
                        : <video src={preview.url} controls playsInline className="mx-auto max-h-[56dvh] w-full rounded-lg" />}
                    <div className="text-xs text-muted-foreground">{[preview.createdAt && dayjs(preview.createdAt).format("YYYY-MM-DD HH:mm"), preview.model, preview.favorite && preview.collection].filter(Boolean).join(" · ")}</div>
                    {preview.prompt && <p className="max-h-28 overflow-y-auto whitespace-pre-wrap break-words">{preview.prompt}</p>}
                    <div className="flex flex-wrap gap-2">
                        {preview.kind === "image" ? <>
                            <button type="button" className={btn.primary} onClick={() => edit(preview, "image")}>继续编辑</button>
                            <button type="button" className={btn.outline} onClick={() => edit(preview, "video")}>生成视频</button>
                        </> : <button type="button" className={btn.primary} onClick={() => edit(preview, "video")}>复用提示词</button>}
                        <button type="button" className={btn.outline} disabled={busy === "canvas"} onClick={() => void run(preview, "canvas")}><Frame className="size-3.5" />去画布</button>
                        <button type="button" className={btn.outline} disabled={busy === "asset"} onClick={() => void run(preview, "asset")}><FolderPlus className="size-3.5" />加入素材库</button>
                        <button type="button" className={btn.outline} disabled={busy === "favorite"} onClick={() => void run(preview, "favorite")}><Heart className="size-3.5" fill={preview.favorite ? "currentColor" : "none"} />{preview.favorite ? "取消收藏" : "收藏"}</button>
                        <button type="button" className={btn.outline} disabled={busy === "download"} onClick={() => void run(preview, "download")}><Download className="size-3.5" />下载</button>
                    </div>
                </div>}
            </Modal>
        </div>
    );
}

export default function StudioWorksPage() {
    return (
        <main className="h-full overflow-y-auto bg-background text-foreground">
            <div className="mx-auto w-full max-w-[1440px] space-y-5 px-4 py-6 sm:px-8">
                <h1 className="text-2xl font-semibold">作品库</h1>
                <StudioWorks />
            </div>
        </main>
    );
}
