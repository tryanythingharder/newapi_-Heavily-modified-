"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ArrowDownWideNarrow, ArrowUpRight, ArrowUpWideNarrow, Check, Download, FolderPlus, Frame, Heart, ImageOff, Images, LoaderCircle, Play, RefreshCw, Shirt, Video, X } from "lucide-react";
import { saveAs } from "file-saver";
import dayjs from "dayjs";

import { useCreateMediaProject } from "@/app/(user)/canvas/use-create-media-project";
import { useStudioDownload } from "@/hooks/use-studio-download";
import { useAssetStore } from "@/stores/use-asset-store";
import { useUserStore } from "@/stores/use-user-store";
import { downloadRemoteMedia, resolveMediaUrl } from "@/services/file-storage";
import { resolveImageUrl } from "@/services/image-storage";
import { LegacyImport } from "./legacy-import";
import { createLibraryView, LibraryPager, LibraryPreview, LibrarySearch } from "./library-view";
import { sendToStudio } from "./studio-session";
import type { MediaKind } from "./store";
import { btn, cn, Empty, Modal, useToast } from "./ui";
import { useStudioScope, type Scope } from "./use-studio-scope";
import { collectWorks, importWorks, loadWorksPage, worksStorage, type LibraryItem, type WorksFilter } from "./works-library";
import s from "./library.module.css";

const filters: { value: WorksFilter; label: string }[] = [
    { value: "all", label: "全部" }, { value: "image", label: "图像" }, { value: "video", label: "视频" }, { value: "favorite", label: "收藏" },
];
const PAGE_SIZE = 30;

type WorksProps = { initialKind?: MediaKind | "all"; compact?: boolean; refreshKey?: number };

export function StudioWorks(props: WorksProps) {
    const scope = useStudioScope();
    if (!scope) return <p role="status" className="p-6 text-sm">正在确认当前账号…</p>;
    return <WorksList key={scope.session.namespace + ":" + scope.session.revision} scope={scope} {...props} />;
}

type View = { kind: WorksFilter; search: string; newestFirst: boolean; page: number; selected: string; checked: string[] };
const useWorksView = createLibraryView<View>();
const completed = (item: LibraryItem) => item.status === "成功" || item.status === "部分成功";
const manual = "独立预览请先下载作品，再到主站画布新建本机项目并手动导入。";

// 完整作品库还要保留原件失效的完成记录。沿用原有解析接口，只读取这一页的媒体。
async function readPage(scope: Scope, options: Pick<View, "kind" | "search" | "newestFirst" | "page">, compact: boolean) {
    const { session, active } = scope;
    const { kind, page, newestFirst, search } = options;
    if (compact) return loadWorksPage(session.accountKey, active, { page: 0, pageSize: 12, filter: kind, search, newestFirst, includeUnavailableImages: true });
    const records = await collectWorks(session.accountKey, active);
    const counts = { all: 0, image: 0, video: 0, favorite: 0 };
    const query = search.trim().toLowerCase();
    const filtered = records.filter(work => {
        if (!work.url && !work.storageKey && !completed(work)) return false;
        counts.all++;
        counts[work.kind]++;
        if (work.favorite) counts.favorite++;
        if (kind === "favorite" ? !work.favorite : kind !== "all" && work.kind !== kind) return false;
        return !query || [work.prompt, work.model].some(text => text?.toLowerCase().includes(query));
    });
    filtered.sort((a, b) => newestFirst ? b.createdAt - a.createdAt : a.createdAt - b.createdAt);
    const slice = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
    const items = await Promise.all(slice.map(async work => {
        const resolve = work.kind === "image" ? resolveImageUrl : resolveMediaUrl;
        const url = work.url || (work.storageKey && active() ? await resolve(work.storageKey).catch(() => "") : "");
        return { ...work, prompt: work.prompt || "", url };
    }));
    return { items, counts, total: filtered.length };
}

function byDate(items: LibraryItem[]) {
    const groups = new Map<string, LibraryItem[]>();
    const now = dayjs();
    for (const item of items) {
        const date = dayjs(item.createdAt);
        const label = !item.createdAt || !date.isValid() ? "时间未知" : date.isSame(now, "day") ? "今天" : date.isSame(now.subtract(1, "day"), "day") ? "昨天" : date.format("YYYY年M月D日");
        if (!groups.has(label)) groups.set(label, []);
        groups.get(label)!.push(item);
    }
    return groups;
}

function WorksList({ scope, initialKind = "all", compact = false, refreshKey = 0 }: WorksProps & { scope: Scope }) {
    const toast = useToast();
    const router = useRouter();
    const { session, active } = scope;
    const downloads = useStudioDownload(active);
    const createMediaProject = useCreateMediaProject();
    const embedded = useUserStore(state => state.runtimeMode === "embedded");
    const addAsset = useAssetStore(state => state.addAsset);
    const storage = useMemo(() => worksStorage(session.accountKey, active), [session, active]);
    const [state, setState] = useState<"loading" | "ready" | "error">("loading");
    const { view, change, viewport } = useWorksView(scope, { kind: initialKind, search: "", newestFirst: true, page: 0, selected: "", checked: [] }, state === "ready", !compact);
    const { kind, newestFirst, search, page, selected, checked } = view;
    const [items, setItems] = useState<LibraryItem[]>([]);
    const [total, setTotal] = useState(0);
    const [counts, setCounts] = useState({ all: 0, image: 0, video: 0, favorite: 0 });
    const [broken, setBroken] = useState<string[]>([]);
    const [busy, setBusy] = useState("");
    const [notice, setNotice] = useState("");
    const [revision, setRevision] = useState(0);
    const refresh = () => setRevision(v => v + 1);
    const filter = (patch: Partial<View>) => {
        setNotice("");
        change({ page: 0, selected: "", checked: [], ...patch }, true);
    };
    const open = (id: string) => { change({ selected: id }); setNotice(""); };

    useEffect(() => {
        if (!active()) return;
        let cancelled = false;
        setState("loading");
        void readPage(scope, { page, kind, search, newestFirst }, compact).then(data => {
            if (cancelled || !active()) return;
            const last = Math.max(0, Math.ceil(data.total / PAGE_SIZE) - 1);
            if (page > last) { filter({ page: last }); return; }
            const visible = (id: string) => data.items.find(work => work.id === id);
            change({ selected: visible(selected) ? selected : "", checked: checked.filter(id => visible(id)?.url) });
            setBroken([]);
            setItems(data.items);
            setTotal(data.total);
            setCounts(data.counts);
            setState("ready");
        }).catch(() => {
            if (!cancelled && active()) setState("error");
        });
        return () => { cancelled = true; };
    }, [scope, active, refreshKey, revision, page, kind, search, newestFirst, compact]);

    const groups = useMemo(() => byDate(items), [items]);
    const unavailable = (item: LibraryItem) => !item.url || broken.includes(item.id);
    const markBroken = (id: string) => setBroken(ids => ids.includes(id) ? ids : [...ids, id]);
    useEffect(() => {
        if (checked.some(id => broken.includes(id))) change({ checked: checked.filter(id => !broken.includes(id)) });
    }, [broken, checked]);
    const available = items.filter(item => completed(item) && !unavailable(item));
    const chosen = available.filter(item => checked.includes(item.id));
    const images = available.filter(item => item.kind === "image");
    const chosenImages = chosen.filter(item => item.kind === "image");
    const selectedIndex = items.findIndex(item => item.id === selected);
    const preview = state === "ready" ? items[selectedIndex] : undefined;
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const edit = (item: LibraryItem, mode: MediaKind) => router.push("/studio/workbench?" + new URLSearchParams({ mode, workId: item.id }));
    const send = (item: LibraryItem, use: "settings" | "reference" | "first_frame") => {
        if (!active() || (use !== "settings" && unavailable(item))) return;
        router.push(sendToStudio(scope, { kind: "work", id: item.id, mode: use === "first_frame" ? "video" : item.kind, use }));
    };
    const report = (text: string, error = false) => {
        if (!active()) return;
        if (compact) toast(text, error ? "error" : "success");
        else setNotice(text);
    };
    const transfer = async (works: LibraryItem[]) => {
        if (busy || !active() || !works.length || works.length > 12 || works.some(item => unavailable(item) || !completed(item))) return;
        if (!embedded) return report(manual, true);
        setBusy("canvas");
        setNotice("");
        try {
            await createMediaProject(works);
            report("已用所选作品新建本机画布。");
        } catch (cause) {
            report(cause instanceof Error ? cause.message : "转入失败，请检查本机项目列表。", true);
        } finally { setBusy(""); }
    };
    const run = async (item: LibraryItem, action: "favorite" | "download" | "asset") => {
        if (busy || !active() || (action !== "favorite" && unavailable(item))) return;
        if (action === "download" && item.kind === "image") return downloads.download([item]);
        setBusy(action);
        setNotice("");
        try {
            if (action === "favorite") {
                await storage.setItem("favorite:" + item.id, !item.favorite);
                if (!active()) return;
                setItems(current => current.map(work => work.id === item.id ? { ...work, favorite: !item.favorite } : work));
                setCounts(current => ({ ...current, favorite: current.favorite + (item.favorite ? -1 : 1) }));
                if (kind === "favorite") refresh();
                return;
            }
            const blob = await downloadRemoteMedia(item.url);
            if (!active()) return;
            const mimeType = item.mimeType || blob.type || (item.kind === "image" ? "image/png" : "video/mp4");
            if (action === "download") {
                saveAs(blob, (item.prompt.slice(0, 24) || "作品") + "." + mimeType.split("/")[1]);
                return;
            }
            const data = { storageKey: item.storageKey, width: item.width || 0, height: item.height || 0, bytes: blob.size, mimeType };
            addAsset({ kind: item.kind, title: item.prompt.slice(0, 32) || "生成作品", coverUrl: item.kind === "image" ? item.url : "", tags: [], source: "studio",
                data: item.kind === "image" ? { ...data, dataUrl: item.url } : { ...data, url: item.url } });
            report("已加入我的素材");
        } catch (cause) {
            report(cause instanceof Error ? cause.message : "操作失败，请重试", true);
        } finally { setBusy(""); }
    };

    const loading = <div role="status" className={s.empty}><LoaderCircle className="animate-spin" size={20} />正在读取作品…</div>;
    if (compact) return (
        <div className="min-h-full space-y-5 bg-[var(--paper)] text-[var(--ink)]">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1">
                    {filters.map((f) => (
                        <button key={f.value} type="button" onClick={() => filter({ kind: f.value })}
                            className={cn("rounded-lg px-3 py-1.5 text-sm transition", kind === f.value ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:text-foreground")}>
                            {f.label}<span className="ml-1.5 text-xs text-muted-foreground">{counts[f.value]}</span>
                        </button>
                    ))}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <input value={search} onChange={(e) => filter({ search: e.target.value })} placeholder="搜索提示词" aria-label="搜索提示词"
                        className="h-8 w-40 rounded-full border border-foreground/10 bg-transparent px-3 text-sm outline-none placeholder:text-muted-foreground/70 focus:border-foreground/30" />
                    <button type="button" className={btn.outline} onClick={() => filter({ newestFirst: !newestFirst })}>
                        {newestFirst ? <ArrowDownWideNarrow className="size-3.5" /> : <ArrowUpWideNarrow className="size-3.5" />}{newestFirst ? "最新优先" : "最早优先"}
                    </button>
                    <button type="button" aria-label="刷新作品" title="刷新" className={btn.outline} onClick={refresh}><RefreshCw className="size-3.5" /></button>
                </div>
            </div>
            {state === "loading" ? loading : state === "error" ? <Empty text="作品读取失败，请刷新重试" /> : <>
                {!total && <Empty text={kind === "favorite" ? "暂无可用的收藏作品" : "暂无可用作品"} />}
                {Array.from(groups, ([label, works]) => (
                    <section key={label}>
                        <h2 className="mb-3 text-sm font-medium">{label}</h2>
                        <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
                            {works.map((item) => (
                                <div key={item.id} className="group relative aspect-[4/3]">
                                    <button type="button" className="relative block size-full cursor-pointer overflow-hidden rounded-xl bg-muted"
                                        aria-label={"预览" + (item.kind === "image" ? "图像" : "视频") + " " + item.prompt} onClick={() => open(item.id)}>
                                        {item.kind === "image" ? (
                                            unavailable(item) ? <span className="text-xs text-muted-foreground">预览不可用</span> :
                                            <img src={item.url} alt={item.prompt} loading="lazy" className="size-full object-cover transition-transform motion-safe:group-hover:scale-105" onError={() => markBroken(item.id)} />
                                        ) : <>
                                            <video src={item.url} className="size-full object-cover" muted playsInline preload="metadata" onError={() => markBroken(item.id)} />
                                            <span className="absolute bottom-2 left-2 rounded-full bg-black/55 p-1.5 text-white"><Play className="size-3.5" fill="currentColor" /></span>
                                        </>}
                                        {item.favorite && <span className="absolute right-2 top-2 rounded-full bg-black/55 p-1.5 text-red-400"><Heart className="size-3.5" fill="currentColor" /></span>}
                                        {item.prompt && <span className="pointer-events-none absolute inset-x-0 bottom-0 line-clamp-2 bg-gradient-to-t from-black/70 to-transparent pl-2 pr-11 pb-1.5 pt-6 text-left text-[11px] leading-4 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">{item.prompt}</span>}
                                    </button>
                                    {item.kind === "image" && <>
                                        <button type="button" aria-label={"下载原图 " + item.prompt} title="下载原图" disabled={downloads.busy || unavailable(item)} onClick={() => downloads.download([item])}
                                            className="absolute bottom-2 right-2 grid size-8 place-items-center rounded-full bg-black/60 text-white hover:bg-black/80 disabled:opacity-40">
                                            <Download className="size-4" />
                                        </button>
                                    </>}
                                </div>
                            ))}
                        </div>
                    </section>
                ))}
                {total > 12 && <Link href="/studio/works" className="text-sm">查看全部作品</Link>}
            </>}
            {downloads.dialog}
            <Modal open={Boolean(preview)} busy={Boolean(downloads.dialog)} title="作品预览" onClose={() => open("")}>
                {preview && <div className="space-y-3">
                    {preview.kind === "image"
                        ? unavailable(preview) ? <p>媒体已失效，无法下载或转入。</p> : <img src={preview.url} alt={preview.prompt} onError={() => markBroken(preview.id)} className="mx-auto max-h-[56dvh] max-w-full rounded-lg object-contain" />
                        : <video src={preview.url} controls playsInline className="mx-auto max-h-[56dvh] w-full rounded-lg" />}
                    <div className="text-xs text-muted-foreground">{[preview.createdAt && dayjs(preview.createdAt).format("YYYY-MM-DD HH:mm"), preview.model, preview.favorite && preview.collection].filter(Boolean).join(" · ")}</div>
                    {preview.prompt && <p className="max-h-28 overflow-y-auto whitespace-pre-wrap break-words">{preview.prompt}</p>}
                    <div className="flex flex-wrap gap-2">
                        {preview.kind === "image" ? <>
                            <button type="button" className={btn.primary} onClick={() => edit(preview, "image")}>继续编辑</button>
                            <button type="button" className={btn.outline} onClick={() => edit(preview, "video")}>生成视频</button>
                        </> : <button type="button" className={btn.primary} onClick={() => edit(preview, "video")}>复用提示词</button>}
                        <button type="button" className={btn.outline} disabled={!!busy || unavailable(preview) || !completed(preview)} onClick={() => void transfer([preview])}><Frame className="size-3.5" />去画布</button>
                        <button type="button" className={btn.outline} disabled={busy === "asset" || unavailable(preview)} onClick={() => void run(preview, "asset")}><FolderPlus className="size-3.5" />加入素材库</button>
                        <button type="button" className={btn.outline} disabled={busy === "favorite"} onClick={() => void run(preview, "favorite")}><Heart className="size-3.5" fill={preview.favorite ? "currentColor" : "none"} />{preview.favorite ? "取消收藏" : "收藏"}</button>
                        <button type="button" className={btn.outline} disabled={busy === "download" || downloads.busy || unavailable(preview)} onClick={() => void run(preview, "download")}><Download className="size-3.5" />{preview.kind === "image" ? "下载原图" : "下载"}</button>
                    </div>
                </div>}
            </Modal>
        </div>
    );

    const failed = preview && unavailable(preview);
    const inSelection = chosen.length > 0;
    return <main className={s.viewport} {...viewport}>
        <div className={s.library}>
            <header className={s.header}>
                <h1>作品库 <span>{counts.all} 件</span></h1>
                <div className={s.actions}>
                    <LegacyImport onImport={async works => {
                        await importWorks(storage, works);
                        if (!active()) return;
                        filter({ kind: "all", search: "", newestFirst: true });
                        refresh();
                    }} />
                    <Link className={s.action} href="/assets">我的素材<ArrowUpRight size={15} /></Link>
                </div>
            </header>
            <div className={s.controls}>
                <div className={s.tabs} role="group" aria-label="作品类型">
                    {filters.map(option => <button type="button" key={option.value} aria-pressed={kind === option.value} onClick={() => filter({ kind: option.value })}>
                        {option.label}<span>{counts[option.value]}</span>
                    </button>)}
                </div>
                <div className={s.tools}>
                    <LibrarySearch value={search} label="搜索提示词或模型" onChange={search => filter({ search })} />
                    <button type="button" className={s.action} onClick={() => filter({ newestFirst: !newestFirst })}>
                        {newestFirst ? <ArrowDownWideNarrow size={16} /> : <ArrowUpWideNarrow size={16} />}{newestFirst ? "最新优先" : "最早优先"}
                    </button>
                    <button type="button" className={s.icon} onClick={refresh} aria-label="刷新作品" title="刷新作品"><RefreshCw size={16} /></button>
                </div>
            </div>
            {state === "loading" ? loading : state === "error" ? <div className={s.empty} role="alert">作品读取失败<button type="button" className={s.action} onClick={refresh}>重新读取</button></div> : <>
                {!total && <section className={s.empty}>
                    <Images size={32} strokeWidth={1.4} />
                    <h2>{search ? "没找到匹配的作品" : kind === "favorite" ? "还没有收藏作品" : "还没有作品"}</h2>
                    {search || kind !== "all" ? <button type="button" className={s.action} onClick={() => filter({ kind: "all", search: "" })}>查看全部作品</button>
                        : <><p>在创作台完成的图片和视频会按日期保存在这里。</p><Link href="/studio?mode=image" className={s.primary}>开始创作<ArrowUpRight size={16} /></Link></>}
                </section>}
                {Array.from(groups, ([label, works]) => <section key={label} className={s.group}>
                    <h2>{label}<span>{works.length} 件</span></h2>
                    <div className={s.grid}>
                        {works.map(item => {
                            const image = item.kind === "image";
                            const missing = unavailable(item);
                            const picked = !missing && checked.includes(item.id);
                            const title = item.prompt || item.model || (image ? "无标题图片" : "无标题视频");
                            return <article key={item.id} className={s.work} data-library-id={item.id} data-picked={picked} data-selecting={inSelection}>
                                <button type="button" className={s.media} aria-label={"预览" + (image ? "图像 " : "视频 ") + title} onClick={() => open(item.id)} data-opener={item.id === selected}>
                                    {missing ? <span className={s.missing}><ImageOff size={22} /><strong>媒体已失效</strong><span>{title}</span></span>
                                        : image ? <img loading="lazy" src={item.url} alt={title} onError={() => markBroken(item.id)} />
                                            : <video muted playsInline preload="metadata" src={item.url} onError={() => markBroken(item.id)} />}
                                    {!missing && <span className={s.caption}>{!image && <Play size={14} fill="currentColor" />}<span>{title}</span></span>}
                                </button>
                                {!missing && completed(item) && <button type="button" className={s.check} aria-label={"选择" + (image ? "图片 " : "视频 ") + title} aria-pressed={picked}
                                    onClick={() => { setNotice(""); change({ checked: picked ? checked.filter(id => id !== item.id) : [...checked, item.id] }); }}>
                                    <span>{picked && <Check size={14} strokeWidth={3} />}</span>
                                </button>}
                                <button type="button" className={s.favorite} aria-label={(item.favorite ? "取消收藏 " : "收藏 ") + title} aria-pressed={!!item.favorite} disabled={!!busy} onClick={() => void run(item, "favorite")}>
                                    <Heart size={16} fill={item.favorite ? "currentColor" : "none"} />
                                </button>
                                {image && <button type="button" className={s.quickDownload} aria-label={"下载原图 " + title} title={missing ? "媒体已失效，无法下载" : "下载原图"} disabled={missing || downloads.busy} onClick={() => downloads.download([item])}><Download size={16} /></button>}
                            </article>;
                        })}
                    </div>
                </section>)}
                {pages > 1 && <LibraryPager page={page + 1} pages={pages} onChange={next => filter({ page: next - 1 })} />}
                {inSelection && <section className={s.batch} aria-label="批量操作">
                    <div className={s.batchRow}>
                        <strong>本页已选 {chosen.length} 件</strong>
                        {images.length > 0 && <button type="button" className={s.action} onClick={() => {
                            const videos = chosen.filter(item => item.kind === "video").map(item => item.id);
                            change({ checked: chosenImages.length === images.length ? videos : [...videos, ...images.map(item => item.id)] });
                            setNotice("");
                        }}>{chosenImages.length === images.length ? "取消全选图片" : "全选本页图片"}</button>}
                        {chosenImages.length > 0 && <button type="button" className={s.action} disabled={downloads.busy} onClick={() => downloads.download(chosenImages)}><Download size={15} />{chosenImages.length > 1 ? "打包下载原图" : "下载原图"}（{chosenImages.length} 张）</button>}
                        <button type="button" className={s.primary} disabled={!!busy || !embedded || chosen.length > 12} onClick={() => void transfer(chosen)}><Frame size={16} />{busy === "canvas" ? "转入中…" : "用所选作品新建画布"}</button>
                        <button type="button" className={s.icon} aria-label="取消选择" title="取消选择" onClick={() => { change({ checked: [] }); setNotice(""); }}><X size={17} /></button>
                    </div>
                    <p>{embedded ? chosen.length > 12 ? "本机画布一次最多转入 12 件，请减少选择。" : "新画布仅保存在本机，每次可转入 1–12 件已完成作品。" : manual}{chosen.length > chosenImages.length && " 视频请在预览中单独下载。"}</p>
                    {notice && <p role="status">{notice}</p>}
                </section>}
                {!inSelection && !preview && notice && <p className={s.note} role="status">{notice}</p>}
            </>}
        </div>
        {downloads.dialog}
        {preview && !downloads.dialog && <LibraryPreview title="作品预览" index={selectedIndex} total={items.length} onClose={() => open("")}
            step={amount => { const next = items[selectedIndex + amount]; if (next) open(next.id); }}
            media={failed ? <div className={s.missing}><ImageOff size={36} />媒体已失效</div>
                : preview.kind === "image" ? <img src={preview.url} alt={preview.prompt || "生成图片"} onError={() => markBroken(preview.id)} />
                    : <video key={preview.id} src={preview.url} controls playsInline onError={() => markBroken(preview.id)} />}>
            <div className={s.meta}>
                <strong>{preview.kind === "image" ? "图片" : "视频"}</strong>
                <span>{preview.createdAt ? dayjs(preview.createdAt).format("YYYY-MM-DD HH:mm") : "时间未知"}</span>
                <button type="button" className={s.icon} disabled={!!busy} aria-label={preview.favorite ? "取消收藏" : "收藏"} aria-pressed={!!preview.favorite} onClick={() => void run(preview, "favorite")}><Heart size={18} fill={preview.favorite ? "currentColor" : "none"} /></button>
            </div>
            <div><h3>提示词</h3><p className={s.prompt}>{preview.prompt || "未记录提示词"}</p></div>
            <dl className={s.specs}>
                {preview.model && <><dt>模型</dt><dd>{preview.model}</dd></>}
                <dt>尺寸</dt><dd>{preview.width && preview.height ? preview.width + " × " + preview.height : preview.size || preview.resolution || "未记录"}</dd>
                {preview.seconds && <><dt>时长</dt><dd>{preview.seconds} 秒</dd></>}
                {preview.quality && <><dt>质量</dt><dd>{preview.quality}</dd></>}
                {preview.favorite && preview.collection && <><dt>收藏夹</dt><dd>{preview.collection}</dd></>}
            </dl>
            {failed && <p className={s.warning} role="status">原件已失效，无法下载、转入或用作参考。仍可复用提示词与参数。</p>}
            {!failed && !completed(preview) && <p className={s.warning}>仅已完成的作品可转入本机画布。</p>}
            <div className={s.choices}>
                <button type="button" className={s.primary} onClick={() => send(preview, "settings")} title="复用提示词与参数">继续创作<ArrowUpRight size={16} /></button>
                {preview.kind === "image" && <>
                    <button type="button" className={s.action} disabled={failed} onClick={() => send(preview, "reference")}><Images size={15} />用作参考图</button>
                    <button type="button" className={s.action} disabled={failed} onClick={() => send(preview, "first_frame")}><Video size={15} />做视频</button>
                    <button type="button" className={s.action} disabled={failed} onClick={() => { if (active()) router.push("/studio/ecommerce?workId=" + encodeURIComponent(preview.id)); }}><Shirt size={15} />做电商套图</button>
                </>}
                <button type="button" className={s.action} disabled={!!busy || failed || !completed(preview) || !embedded} onClick={() => void transfer([preview])}><Frame size={15} />{busy === "canvas" ? "转入中…" : "转入本机画布"}</button>
                <button type="button" className={s.action} disabled={!!busy || failed} onClick={() => void run(preview, "asset")}><FolderPlus size={15} />加入素材</button>
                <button type="button" className={s.action} disabled={!!busy || downloads.busy || failed} onClick={() => void run(preview, "download")}><Download size={15} />{preview.kind === "image" ? "下载原图" : "下载视频"}</button>
            </div>
            {!embedded && !failed && <p className={s.note}>{manual}</p>}
            {notice && <p role="status" className={s.note}>{notice}</p>}
        </LibraryPreview>}
    </main>;
}

export default function StudioWorksPage() {
    return <StudioWorks />;
}
