"use client";

import { ArrowUpRight, AudioLines, Copy, Download, FolderOpen, ImageOff, Images, PencilLine, Plus, Tags, Trash2, Upload, Video } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { App, ConfigProvider, Modal } from "antd";
import { saveAs } from "file-saver";

import { AssetFormModal } from "@/components/assets/asset-form-modal";
import { useCopyText } from "@/hooks/use-copy-text";
import { formatBytes } from "@/lib/image-utils";
import { useAssetStore, type Asset, type AssetKind } from "@/stores/use-asset-store";
import { createLibraryView, LibraryPager, LibraryPreview, LibrarySearch } from "../studio/library-view";
import { sendToStudio } from "../studio/studio-session";
import { useStudioScope, type Scope } from "../studio/use-studio-scope";
import { exportAssets, readAssetPackage } from "./asset-transfer";
import s from "../studio/library.module.css";

const kinds = { all: "全部", text: "文本", image: "图片", video: "视频", audio: "音频" };
type View = { keyword: string; kind: AssetKind | "all"; category: string; tags: string[]; page: number; pageSize: number; selected: string };
const initial: View = { keyword: "", kind: "all", category: "", tags: [], page: 1, pageSize: 12, selected: "" };
const useAssetsView = createLibraryView<View>();

export default function AssetsPage() {
    const scope = useStudioScope();
    if (!scope) return <p role="status" className="p-6 text-sm">正在确认当前账号…</p>;
    return <Assets key={scope.session.namespace + ":" + scope.session.revision} scope={scope} />;
}

function Assets({ scope }: { scope: Scope }) {
    const { message } = App.useApp();
    const router = useRouter();
    const copyText = useCopyText();
    const assetInputRef = useRef<HTMLInputElement>(null);
    const assets = useAssetStore(state => state.assets);
    const addAsset = useAssetStore(state => state.addAsset);
    const removeAsset = useAssetStore(state => state.removeAsset);
    const { view, change, viewport } = useAssetsView(scope, initial, true);
    const { keyword, kind, category, tags, page, pageSize, selected } = view;
    const [editingAsset, setEditingAsset] = useState<Asset | null>(null);
    const [isAssetOpen, setIsAssetOpen] = useState(false);
    const [deletingAsset, setDeletingAsset] = useState<Asset | null>(null);
    const [showTags, setShowTags] = useState(tags.length > 0);
    const [busy, setBusy] = useState("");
    const [broken, setBroken] = useState<Record<string, string>>({});
    const validAssets = useMemo(() => assets.filter(asset => ["text", "image", "video", "audio"].includes(asset.kind)), [assets]);
    const categories = useMemo(() => Array.from(new Set(validAssets.flatMap(asset => asset.category ? [asset.category] : []))), [validAssets]);
    const allTags = useMemo(() => Array.from(new Set(validAssets.flatMap(asset => asset.tags))), [validAssets]);
    const filtered = useMemo(() => {
        const query = keyword.trim().toLowerCase();
        return validAssets.filter(asset => {
            if (kind !== "all" && asset.kind !== kind) return false;
            if (category && asset.category !== category) return false;
            if (tags.length && !tags.some(tag => asset.tags.includes(tag))) return false;
            return !query || [asset.title, asset.source, asset.category, ...asset.tags, asset.kind === "text" ? asset.data.content : asset.data.mimeType].join(" ").toLowerCase().includes(query);
        });
    }, [validAssets, keyword, kind, category, tags]);
    const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
    const visible = filtered.slice((page - 1) * pageSize, page * pageSize);
    const preview = visible.find(asset => asset.id === selected);
    const failed = (asset: Asset) => asset.kind !== "text" && (broken[asset.id] === asset.updatedAt || !(asset.kind === "image" ? asset.data.dataUrl : asset.data.url));
    const markBroken = (asset: Asset) => setBroken(items => ({ ...items, [asset.id]: asset.updatedAt }));
    const filter = (patch: Partial<View>) => change({ page: 1, selected: "", ...patch }, true);
    const reset = () => filter({ ...initial, pageSize });
    const closePreview = () => change({ selected: "" });
    useEffect(() => {
        if (page > pages) change({ page: pages, selected: "" }, true);
    }, [page, pages]);

    function openForm(asset: Asset | null) {
        closePreview();
        setEditingAsset(asset);
        setIsAssetOpen(true);
    }
    function sendAsset(asset: Asset, mode: "image" | "video") {
        if (!scope.active() || failed(asset) || (asset.kind !== "text" && asset.kind !== "image")) return;
        const use = asset.kind === "text" ? "text" : mode === "image" ? "reference" : "first_frame";
        router.push(sendToStudio(scope, { kind: "asset", id: asset.id, mode, use }));
    }
    function save(asset: Asset) {
        if (!scope.active() || failed(asset)) return;
        if (asset.kind === "text") {
            copyText(asset.data.content, "文本已复制");
            return;
        }
        const url = asset.kind === "image" ? asset.data.dataUrl : asset.data.url;
        saveAs(url, (asset.title || "asset") + "." + (asset.data.mimeType.split("/")[1] || "png"));
    }
    async function exportAll() {
        if (!scope.active() || busy || !validAssets.length) return;
        setBusy("export");
        try { await exportAssets(validAssets); }
        catch { if (scope.active()) message.error("导出失败，请检查素材文件是否可用"); }
        finally { setBusy(""); }
    }
    async function importZip(file?: File) {
        if (!file || busy || !scope.active()) return;
        setBusy("import");
        try {
            const imported = await readAssetPackage(file);
            if (!scope.active()) return;
            for (const { id, createdAt, updatedAt, ...asset } of imported) addAsset(asset);
            reset();
            message.success(`已导入 ${imported.length} 个素材`);
        } catch {
            if (scope.active()) message.error("导入失败，请选择有效的素材压缩包");
        } finally {
            if (assetInputRef.current) assetInputRef.current.value = "";
            setBusy("");
        }
    }
    function confirmDelete() {
        if (!deletingAsset || !scope.active()) return;
        removeAsset(deletingAsset.id);
        message.success("素材已删除");
        setDeletingAsset(null);
    }
    function saveButton(asset: Asset, detailed = false) {
        const label = asset.kind === "text" ? "复制文本" : "下载" + kinds[asset.kind];
        return <button type="button" className={detailed ? s.action : s.icon} disabled={failed(asset)} title={failed(asset) ? "媒体已失效，无法下载" : label}
            aria-label={detailed ? label : label + " " + asset.title} onClick={() => save(asset)}>
            {asset.kind === "text" ? <Copy size={16} /> : <Download size={16} />}{detailed && label}
        </button>;
    }

    return <main className={s.viewport} {...viewport}>
        <div className={s.library}>
            <header className={s.header}>
                <h1>我的素材 <span>{validAssets.length} 项</span></h1>
                <div className={s.actions}>
                    <button type="button" className={s.action} disabled={!!busy || !validAssets.length} title="导出全部素材为 ZIP" onClick={() => void exportAll()}><Download size={15} />{busy === "export" ? "导出中…" : "导出素材"}</button>
                    <button type="button" className={s.action} disabled={!!busy} onClick={() => assetInputRef.current?.click()}><Upload size={15} />{busy === "import" ? "导入中…" : "导入素材"}</button>
                    <button type="button" className={s.primary} onClick={() => openForm(null)}><Plus size={16} />新增素材</button>
                    <input ref={assetInputRef} type="file" accept="application/zip,.zip" hidden onChange={event => void importZip(event.target.files?.[0])} />
                </div>
            </header>
            <div className={s.controls}>
                <div className={s.tabs} role="group" aria-label="素材类型">
                    {(Object.keys(kinds) as View["kind"][]).map(value => <button type="button" key={value} aria-pressed={kind === value} onClick={() => filter({ kind: value })}>{kinds[value]}</button>)}
                </div>
                <div className={s.tools}>
                    <LibrarySearch label="搜索标题、内容、分类、标签或来源" value={keyword} onChange={keyword => filter({ keyword })} />
                    <select className={s.select} aria-label="素材分类" value={category} onChange={event => filter({ category: event.target.value })}>
                        <option value="">全部分类</option>
                        {categories.map(name => <option key={name} value={name}>{name}</option>)}
                    </select>
                    <button type="button" className={s.action} aria-expanded={showTags} onClick={() => setShowTags(!showTags)}><Tags size={15} />标签{tags.length > 0 && " · " + tags.length}</button>
                </div>
                {showTags && <div className={s.tags} role="group" aria-label="筛选标签">
                    {allTags.length ? <>
                        <button type="button" aria-pressed={!tags.length} onClick={() => filter({ tags: [] })}>全部标签</button>
                        {allTags.map(tag => <button type="button" key={tag} aria-pressed={tags.includes(tag)} onClick={() => filter({ tags: tags.includes(tag) ? tags.filter(t => t !== tag) : [...tags, tag] })}>{tag}</button>)}
                    </> : <span>编辑素材时可添加标签。</span>}
                </div>}
            </div>
            {!visible.length ? <section className={s.empty}>
                <FolderOpen size={32} strokeWidth={1.4} />
                <h2>{validAssets.length ? "没有找到匹配的素材" : "还没有素材"}</h2>
                {validAssets.length ? <button type="button" className={s.action} onClick={reset}>清除筛选</button> : <p>添加常用的文本、图片、视频或音频，也可以从作品库加入素材。</p>}
            </section> : <>
                <div className={s.resultLine}>
                    <span>{filtered.length} 项素材</span>
                    {(keyword || kind !== "all" || category || tags.length > 0) && <button type="button" onClick={reset}>清除筛选</button>}
                </div>
                <div className={s.assetGrid}>
                    {visible.map(asset => {
                        const usable = asset.kind === "text" || asset.kind === "image";
                        const open = () => change({ selected: asset.id });
                        return <article key={asset.id} data-library-id={asset.id} className={s.asset}>
                            <button type="button" className={s.assetOpen} aria-label={"查看素材 " + asset.title} data-opener={selected === asset.id} onClick={open}>
                                <span className={s.assetCover}>
                                    <AssetMedia asset={asset} failed={failed(asset)} onError={() => markBroken(asset)} />
                                    <span className={s.kind}>{kinds[asset.kind]}</span>
                                </span>
                                <span className={s.assetInfo}>
                                    <strong>{asset.title || "未命名素材"}</strong>
                                    <span>{[asset.category, ...asset.tags.slice(0, 3).map(tag => "#" + tag)].filter(Boolean).join(" · ") || asset.source || "未分类"}</span>
                                </span>
                            </button>
                            <div className={s.assetTools}>
                                <button type="button" className={s.use} onClick={open} disabled={usable && failed(asset)}>{usable ? "用于创作" : "查看详情"}<ArrowUpRight size={14} /></button>
                                {saveButton(asset)}
                                <button type="button" className={s.icon} aria-label={"编辑 " + asset.title} title="编辑" onClick={() => openForm(asset)}><PencilLine size={15} /></button>
                                <button type="button" className={s.icon} aria-label={"删除 " + asset.title} title="删除" onClick={() => setDeletingAsset(asset)}><Trash2 size={15} /></button>
                            </div>
                        </article>;
                    })}
                </div>
                <LibraryPager page={page} pages={pages} onChange={page => filter({ page })}>
                    <select className={s.select} aria-label="每页素材数量" value={pageSize} onChange={event => filter({ pageSize: Number(event.target.value) })}>
                        {[12, 24, 48, 96].map(value => <option value={value} key={value}>{value} 项 / 页</option>)}
                    </select>
                </LibraryPager>
            </>}
        </div>
        {preview && <LibraryPreview title="素材详情" onClose={closePreview} media={<AssetMedia asset={preview} detailed failed={failed(preview)} onError={() => markBroken(preview)} />}>
            <div><h3>{kinds[preview.kind]}</h3><h2>{preview.title || "未命名素材"}</h2></div>
            <dl className={s.specs}>
                <dt>来源</dt><dd>{preview.source || "未标注"}</dd>
                <dt>分类</dt><dd>{preview.category || "未分类"}</dd>
                <dt>标签</dt><dd>{preview.tags.join("、") || "无"}</dd>
                {preview.kind !== "text" && <><dt>文件</dt><dd>{assetSummary(preview)}</dd></>}
            </dl>
            {failed(preview) && <p className={s.warning}>媒体已失效，无法下载或用于创作。请编辑素材并更换文件。</p>}
            {(preview.kind === "image" || preview.kind === "text") && <div>
                <h3>用于创作</h3>
                <div className={s.choices}>
                    <button type="button" className={s.primary} disabled={failed(preview)} onClick={() => sendAsset(preview, "image")}><Images size={16} />{preview.kind === "text" ? "追加到图片提示词" : "用作图片参考"}</button>
                    <button type="button" className={s.action} disabled={failed(preview)} onClick={() => sendAsset(preview, "video")}><Video size={16} />{preview.kind === "text" ? "追加到视频提示词" : "用作视频首帧"}</button>
                </div>
            </div>}
            <div className={s.choices}>
                {saveButton(preview, true)}
                <button type="button" className={s.action} onClick={() => openForm(preview)}><PencilLine size={15} />编辑素材</button>
            </div>
        </LibraryPreview>}
        <ConfigProvider theme={{ token: { controlHeight: 44, controlHeightLG: 44, borderRadiusLG: 14 } }}>
            <AssetFormModal open={isAssetOpen} asset={editingAsset} onClose={() => setIsAssetOpen(false)} />
            <Modal title="删除素材" open={Boolean(deletingAsset)} onCancel={() => setDeletingAsset(null)} onOk={confirmDelete} okText="删除" okButtonProps={{ danger: true }} cancelText="取消">
                确定删除「{deletingAsset?.title}」吗？删除后会从我的素材中移除。
            </Modal>
        </ConfigProvider>
    </main>;
}

function AssetMedia({ asset, detailed, failed, onError }: { asset: Asset; detailed?: boolean; failed: boolean; onError: () => void }) {
    const [badCover, setBadCover] = useState("");
    if (failed) return <span className={s.missing}><ImageOff size={22} />媒体已失效</span>;
    if (!detailed && asset.coverUrl && badCover !== asset.coverUrl && (asset.kind !== "image" || asset.coverUrl !== asset.data.dataUrl)) {
        return <img loading="lazy" src={asset.coverUrl} alt="" onError={() => setBadCover(asset.coverUrl)} />;
    }
    if (asset.kind === "text") return <span className={s.textContent}>{asset.data.content}</span>;
    if (asset.kind === "image") return <img loading={detailed ? "eager" : "lazy"} src={asset.data.dataUrl} alt={asset.title} onError={onError} />;
    if (asset.kind === "video") return <video src={asset.data.url} poster={asset.coverUrl || undefined} muted={!detailed} controls={detailed} playsInline preload="metadata" onError={onError} />;
    return <span className={s.audio}><AudioLines size={44} strokeWidth={1.4} />{detailed && <audio controls src={asset.data.url} onError={onError} />}</span>;
}

function assetSummary(asset: Exclude<Asset, { kind: "text" }>) {
    const dimensions = asset.kind !== "audio" && asset.data.width && asset.data.height ? asset.data.width + " × " + asset.data.height : "";
    return [dimensions, asset.data.bytes && formatBytes(asset.data.bytes), asset.data.mimeType].filter(Boolean).join(" · ");
}
