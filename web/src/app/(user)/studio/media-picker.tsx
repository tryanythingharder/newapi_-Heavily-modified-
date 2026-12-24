"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Search, Upload, X } from "lucide-react";
import { useAssetStore, type ImageAsset } from "@/stores/use-asset-store";
import { resolveImageUrl, uploadImage } from "@/services/image-storage";
import type { Ref } from "./draft-media";
import { loadWorksPage, resolveWork, type LibraryItem } from "./works-library";
import type { Scope } from "./use-studio-scope";
import s from "./media-picker.module.css";

export async function assetReference(id: string, active: Scope["active"]): Promise<Ref> {
    const lookup = () => useAssetStore.getState().assets.find(a => a.id === id);
    const asset = lookup();
    if (!active() || asset?.kind !== "image") throw new Error("素材不可用，请重新选择");
    const { storageKey, dataUrl, bytes, mimeType } = asset.data;
    const url = await resolveImageUrl(storageKey, dataUrl);
    if (!url || !active() || lookup() !== asset) throw new Error("素材已变化，请重新选择");
    const stored = storageKey ? { url, storageKey, bytes, mimeType } : await uploadImage(url, { localOnly: true });
    if (!active() || lookup() !== asset) throw new Error("素材已变化，请重新选择");
    return { role: "reference", id: asset.id, name: asset.title, storageKey: stored.storageKey, dataUrl: stored.url, type: stored.mimeType, bytes: stored.bytes };
}

export function workReference(work: LibraryItem): Ref {
    return { role: "reference", id: work.id, workId: work.id, storageKey: work.storageKey, dataUrl: work.url,
        name: work.prompt?.slice(0, 24) || "图片作品", type: work.mimeType || work.url.match(/^data:(image\/\w+)/)?.[1] || "" };
}

type Props = {
    scope: Scope; title: string; used: number; max: number;
    onClose: () => void; onFile: () => void; onPick: (image: Ref) => void;
    onText?: (text: string) => void;
};

export function MediaPicker({ scope, title, used, max, onClose, onFile, onPick, onText }: Props) {
    const { session, active } = scope;
    const dialog = useRef<HTMLDialogElement>(null);
    const [source, setSource] = useState<"最近作品" | "我的素材">("最近作品");
    const [search, setSearch] = useState("");
    const [page, setPage] = useState(0);
    const [works, setWorks] = useState<Awaited<ReturnType<typeof loadWorksPage>>>();
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [chosen, select] = useState("");
    const assets = useAssetStore(state => state.assets);
    const fromWorks = source === "最近作品";
    const canAdd = used < max;
    const size = 12;
    const mounted = useRef(false);
    useEffect(() => {
        mounted.current = true;
        const el = dialog.current!;
        el.showModal();
        return () => { mounted.current = false; el.close(); };
    }, []);
    useEffect(() => {
        let canceled = false;
        setError(""); select(""); setWorks(undefined);
        if (fromWorks && active()) void loadWorksPage(session.accountKey, active, { filter: "image", page, pageSize: size, search, newestFirst: true })
            .then(data => { if (!canceled && active()) setWorks(data); })
            .catch(() => { if (!canceled && active()) setError("作品读取失败，请重新打开选择器"); });
        return () => { canceled = true; };
    }, [page, search, fromWorks, active, session.accountKey]);
    const allowText = !!onText;
    const items = useMemo(() => assets.filter((a): a is ImageAsset | Extract<typeof a,{kind:"text"}> =>
        (a.kind === "image" || (a.kind === "text" && allowText)) && [a.title, a.category, ...a.tags].join(" ").toLowerCase().includes(search.trim().toLowerCase())), [assets, allowText, search]);
    const [originals, setOriginals] = useState(new Map<ImageAsset, string>());
    useEffect(() => {
        let canceled = false;
        setOriginals(new Map());
        if (fromWorks || !active()) return;
        const missing = items.slice(page * size, (page + 1) * size).filter((a): a is ImageAsset =>
            a.kind === "image" && !a.data.dataUrl && !a.coverUrl && !!a.data.storageKey);
        for (const asset of missing) {
            void resolveImageUrl(asset.data.storageKey).catch(() => "").then(url => {
                if (!canceled && active()) setOriginals(prev => new Map(prev).set(asset, url));
            });
        }
        return () => { canceled = true; };
    }, [fromWorks, active, items, page]);
    const choices = fromWorks ? (works?.items ?? []).map(a => ({ id: a.id, label: a.prompt || "图片作品", url: a.url, text: "" }))
        : items.slice(page * size, (page+1)*size).map(a => ({ id: a.id, label: a.title, url: a.kind === "image" ? a.data.dataUrl || a.coverUrl || originals.get(a) : "", text: a.kind === "text" ? a.data.content : "", loading: a.kind === "image" && !!a.data.storageKey && !originals.has(a) }));
    const current = choices.find(c => c.id === chosen && (c.text || (canAdd && c.url)));
    const pages = Math.ceil((fromWorks ? works?.total || 0 : items.length) / size);
    async function accept() {
        if (!active() || !current || busy) return;
        setBusy(true); setError("");
        try {
            const live = () => mounted.current && active();
            if (current.text) {
                const asset = useAssetStore.getState().assets.find(a => a.id === chosen);
                if (asset?.kind !== "text" || asset.data.content !== current.text) throw new Error("文字已变化，请重新选择");
                onText?.(asset.data.content);
            } else {
                const work = fromWorks ? await resolveWork(chosen, session.accountKey, live) : null;
                if (fromWorks && (work?.id !== chosen || work.kind !== "image" || !work.url)) throw new Error("找不到原图，请重新选择");
                const image = work ? workReference(work) : await assetReference(chosen, live);
                if (live()) onPick(image);
            }
            if (live()) onClose();
        } catch (err) { if (mounted.current && active()) setError(err instanceof Error ? err.message : "读取失败，请重新选择"); }
        finally { if (mounted.current) setBusy(false); }
    }
    return <dialog ref={dialog} className={s.picker} aria-label={title} onCancel={e => { e.preventDefault(); onClose(); }} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
        <div className={s.inner}>
            <header><strong>{title}</strong><span>{used} / {max} 张</span><button aria-label="关闭" onClick={onClose}><X size={18}/></button></header>
            <div className={s.tabs}>
                {(["最近作品", "我的素材"] as const).map(tab => <button key={tab} aria-pressed={source === tab} disabled={busy} onClick={() => { setSource(tab); setPage(0); setSearch(""); }}>{tab}</button>)}
                <button disabled={busy || !canAdd} onClick={() => { onFile(); onClose(); }}><Upload size={16}/>本机图片</button>
            </div>
            <label className={s.search}><Search size={16}/><input autoFocus type="search" aria-label="搜索素材" placeholder={fromWorks ? "搜索描述或模型" : "搜索标题、分类或标签"} value={search} disabled={busy} onChange={e => { setSearch(e.target.value); setPage(0); }}/></label>
            <div className={s.list}>
                {!choices.length && !error && <p role="status">{fromWorks && !works ? "正在读取作品…" : search ? "没有匹配的素材" : fromWorks ? "暂无图片作品，可以从本机添加" : "没有可用素材"}</p>}
                {choices.map(c => <button key={c.id} aria-pressed={chosen === c.id} title={c.label} disabled={busy || (!c.text && (!canAdd || !c.url))} onClick={() => { select(c.id); setError(""); }}>
                    {c.text ? <span>{c.text}</span> : c.url ? <img src={c.url} alt={c.label} /> : <span>{"loading" in c && c.loading ? "读取中…" : "素材不可用"}</span>}{chosen === c.id && <Check size={22}/>}
                </button>)}
            </div>
            {current && <div className={s.preview}>{current.text || <><img src={current.url} alt="所选图片预览"/><span>{current.label}</span></>}</div>}
            {error && <p role="alert">{error}</p>}
            <footer>{pages > 1 && <><button aria-label="上一页" disabled={busy || !page} onClick={() => setPage(page - 1)}><ChevronLeft size={16}/></button>{page+1} / {pages}<button aria-label="下一页" disabled={busy || page + 1 >= pages} onClick={() => setPage(page+1)}><ChevronRight size={16}/></button></>}
                <button disabled={!current || busy} onClick={() => void accept()}>{busy ? "读取中…" : current?.text ? "追加描述" : "使用图片"}</button></footer>
        </div>
    </dialog>;
}
