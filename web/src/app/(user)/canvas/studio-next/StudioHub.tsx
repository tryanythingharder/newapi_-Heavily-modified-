"use client";

/*
 * Canvas Studio Next — prototype rebuilt for infinite-canvas, 2026-12-16.
 * Visual and interaction reference: videvo-canvas-source Canvas Studio
 * (Copyright (C) 2023-2026 QuantumNous, AGPL-3.0-or-later; see project NOTICE).
 */

import "./studio-next.css";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
    ArrowLeft,
    ArrowUp,
    ArrowUpRight,
    ChevronDown,
    Copy,
    Download,
    Film,
    Image as ImageIcon,
    Loader2,
    Paperclip,
    Pencil,
    Plus,
    Sparkles,
    Trash2,
    Upload,
    X,
} from "lucide-react";

import { useCanvasStore } from "../stores/use-canvas-store";
import { adaptLegacyProject } from "./legacy";
import { formatRelativeTime, sanitizeFileName } from "./format";
import { AGENT_MODELS, IMAGE_MODELS, RATIO_OPTIONS, VIDEO_MODELS } from "./presets";
import { serializeStudioProject } from "./project-io";
import {
    adoptLegacyStudioProject,
    createStudioProject,
    deleteStudioProject,
    duplicateStudioProject,
    exportStudioProject,
    getStudioProject,
    importStudioProject,
    renameStudioProject,
    useStudioStore,
} from "./proto-store";
import { STUDIO_TEMPLATES, buildTemplateGraph, type ComposerMode } from "./templates";
import type { StudioAttachment, StudioEdge, StudioNode, StudioProject } from "./types";
import { MiniBoard } from "./components/MiniBoard";
import { StudioModal } from "./components/Modal";

const MAX_ATTACHMENTS = 4;
const MAX_INLINE_IMAGE_BYTES = 900 * 1024;

type HubItem = { project: StudioProject; legacy: boolean };
type FilterId = "all" | "local" | "legacy";

function readFileAsDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
        reader.onerror = () => reject(new Error("read failed"));
        reader.readAsDataURL(file);
    });
}

function isStudioImageFile(name: string): boolean {
    return /\.(png|jpe?g|webp|gif|avif)$/i.test(name);
}

const MODE_TABS: Array<{ id: ComposerMode; label: string; icon: typeof Sparkles }> = [
    { id: "agent", label: "智能画布", icon: Sparkles },
    { id: "video", label: "视频创作", icon: Film },
    { id: "image", label: "图片创作", icon: ImageIcon },
];

const COMPOSER_PLACEHOLDER: Record<ComposerMode, string> = {
    agent: "描述一个想法、一支短片或一套视觉风格，让 Director Agent 帮你铺成完整画布…",
    video: "描述你想生成的镜头：主体、场景、运镜与光线，例如「清晨薄雾漫过松林，镜头缓慢推近茶罐」…",
    image: "描述你想生成的画面：主体、构图、色调与材质，例如「粗陶茶罐与亚麻布，暖金侧逆光，留白」…",
};

export default function StudioHub() {
    const router = useRouter();
    const store = useStudioStore();
    const legacyProjects = useCanvasStore((state) => state.projects);

    const [filter, setFilter] = useState<FilterId>("all");
    const [toast, setToast] = useState<string | null>(null);
    const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const showToast = useCallback((message: string) => {
        setToast(message);
        if (toastTimer.current) clearTimeout(toastTimer.current);
        toastTimer.current = setTimeout(() => setToast(null), 3000);
    }, []);
    useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

    const importInputRef = useRef<HTMLInputElement>(null);
    const attachInputRef = useRef<HTMLInputElement>(null);
    const textareaRef = useRef<HTMLTextAreaElement>(null);

    const [mode, setMode] = useState<ComposerMode>("agent");
    const [prompt, setPrompt] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [attachments, setAttachments] = useState<StudioAttachment[]>([]);
    const [modelIndex, setModelIndex] = useState(0);
    const [ratioIndex, setRatioIndex] = useState(3);
    const [dragOver, setDragOver] = useState(false);

    const [renameTarget, setRenameTarget] = useState<HubItem | null>(null);
    const [renameDraft, setRenameDraft] = useState("");
    const renameInputRef = useRef<HTMLInputElement>(null);
    const [deleteTarget, setDeleteTarget] = useState<HubItem | null>(null);
    const [deleting, setDeleting] = useState(false);
    const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

    const legacyById = useMemo(() => new Map(legacyProjects.map((project) => [project.id, project])), [legacyProjects]);
    const protoIds = useMemo(() => new Set(store.projects.map((project) => project.id)), [store.projects]);
    const hiddenLegacy = useMemo(() => new Set(store.hiddenLegacyIds), [store.hiddenLegacyIds]);

    const allItems = useMemo<HubItem[]>(() => {
        const protoItems: HubItem[] = store.projects.map((project) => ({ project, legacy: false }));
        const legacyItems: HubItem[] = [];
        for (const legacy of legacyProjects) {
            if (protoIds.has(legacy.id) || hiddenLegacy.has(legacy.id)) continue;
            const adapted = adaptLegacyProject(legacy);
            if (adapted) legacyItems.push({ project: adapted, legacy: true });
        }
        return [...protoItems, ...legacyItems].sort(
            (a, b) => new Date(b.project.updatedAt).getTime() - new Date(a.project.updatedAt).getTime(),
        );
    }, [store.projects, legacyProjects, protoIds, hiddenLegacy]);

    const items = useMemo(
        () => (filter === "all" ? allItems : allItems.filter((item) => (filter === "legacy" ? item.legacy : !item.legacy))),
        [allItems, filter],
    );
    const hasLegacy = allItems.some((item) => item.legacy);
    const loading = !store.hydrated;

    const stats = useMemo(() => {
        let nodes = 0;
        let edges = 0;
        for (const item of allItems) {
            nodes += item.project.nodes.length;
            edges += item.project.edges.length;
        }
        return { canvases: allItems.length, nodes, edges };
    }, [allItems]);

    const modelList = mode === "video" ? VIDEO_MODELS : mode === "image" ? IMAGE_MODELS : AGENT_MODELS;
    const model = modelList[modelIndex % modelList.length] ?? modelList[0];
    const ratio = RATIO_OPTIONS[ratioIndex % RATIO_OPTIONS.length] ?? RATIO_OPTIONS[0];

    const sendDisabled = !prompt.trim() && attachments.length === 0;

    const selectMode = (next: ComposerMode) => {
        setMode(next);
        setModelIndex(0);
    };

    const handleComposerSubmit = () => {
        if (sendDisabled || submitting) return;
        setSubmitting(true);
        try {
            const id = createStudioProject({ template: "composer", prompt, mode, attachments });
            router.push(`/canvas/${id}`);
        } finally {
            setSubmitting(false);
        }
    };

    const handleAddFiles = async (files: FileList | File[]) => {
        const picked = Array.from(files).slice(0, Math.max(0, MAX_ATTACHMENTS - attachments.length));
        if (!picked.length) {
            showToast(`最多添加 ${MAX_ATTACHMENTS} 个参考文件`);
            return;
        }
        const next: StudioAttachment[] = [];
        for (const file of picked) {
            let dataUrl: string | undefined;
            if (isStudioImageFile(file.name) && file.size <= MAX_INLINE_IMAGE_BYTES) {
                dataUrl = await readFileAsDataUrl(file).catch(() => undefined);
            }
            next.push({
                id: `att_${Date.now().toString(36)}_${next.length}`,
                name: file.name.slice(0, 80),
                dataUrl: dataUrl || undefined,
                size: file.size,
            });
        }
        setAttachments((previous) => [...previous, ...next]);
        showToast(dataUrlNotice(next));
    };

    const handleTemplate = (templateId: (typeof STUDIO_TEMPLATES)[number]["id"]) => {
        const id = createStudioProject({ template: templateId });
        router.push(`/canvas/${id}`);
    };

    const handleBlank = () => {
        const id = createStudioProject({ template: "blank" });
        router.push(`/canvas/${id}`);
    };

    const handleImportFile = async (file: File | undefined) => {
        if (!file) return;
        if (!/\.json$/i.test(file.name)) {
            showToast("原型导入支持 .json / .canvas.json 文件");
            return;
        }
        try {
            const parsed: unknown = JSON.parse(await file.text());
            const result = importStudioProject(parsed);
            if (result.ok) {
                showToast(`已导入「${getStudioProject(result.id)?.title ?? "画布"}」`);
                setFilter("all");
            } else {
                showToast(result.error);
            }
        } catch {
            showToast("JSON 解析失败，请检查文件内容");
        }
    };

    useEffect(() => {
        if (!renameTarget) return;
        const frame = requestAnimationFrame(() => {
            renameInputRef.current?.focus();
            renameInputRef.current?.select();
        });
        return () => cancelAnimationFrame(frame);
    }, [renameTarget]);

    const openRename = (item: HubItem) => {
        setRenameDraft(item.project.title);
        setRenameTarget(item);
    };

    const commitRename = () => {
        if (!renameTarget) return;
        const title = renameDraft.trim();
        if (!title) return;
        if (renameTarget.legacy) {
            const raw = legacyById.get(renameTarget.project.id);
            if (raw) adoptLegacyStudioProject(raw, renameTarget.project.id, title);
        } else {
            renameStudioProject(renameTarget.project.id, title);
        }
        setRenameTarget(null);
        showToast("已重命名画布");
    };

    const handleDuplicate = (item: HubItem) => {
        let created: string | null = null;
        if (item.legacy) {
            const raw = legacyById.get(item.project.id);
            const adoptedId = raw ? adoptLegacyStudioProject(raw, item.project.id) : null;
            created = adoptedId ? duplicateStudioProject(adoptedId) : null;
        } else {
            created = duplicateStudioProject(item.project.id);
        }
        showToast(created ? `已创建副本「${getStudioProject(created)?.title ?? "画布"}」` : "复制失败");
        if (created) setFilter("all");
    };

    const handleExport = (item: HubItem) => {
        const json = exportStudioProject(item.project.id) ?? serializeStudioProject(item.project);
        const blob = new Blob([json], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = `${sanitizeFileName(item.project.title)}.canvas.json`;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        showToast("已导出 .canvas.json 备份");
    };

    const confirmDelete = async () => {
        if (!deleteTarget || deleting) return;
        setDeleting(true);
        const target = deleteTarget;
        setPendingDeleteId(target.project.id);
        if (target.legacy) {
            try {
                await useCanvasStore.getState().deleteProjects([target.project.id]);
            } catch {
                // Legacy account deletion is best-effort; the local tombstone below still hides the canvas.
            }
        }
        deleteStudioProject(target.project.id);
        setDeleting(false);
        setPendingDeleteId(null);
        setDeleteTarget(null);
        showToast(`已删除「${target.project.title}」`);
    };

    return (
        <div className="cs-root cs-hub" role="main" aria-label="Canvas Studio 画布库">
            <input
                ref={importInputRef}
                type="file"
                accept=".json,.canvas.json,application/json"
                className="cs-hidden-input"
                aria-label="导入画布 JSON"
                onChange={(event) => {
                    void handleImportFile(event.target.files?.[0]);
                    event.target.value = "";
                }}
            />
            <input
                ref={attachInputRef}
                type="file"
                accept="image/*,.txt,.md,.pdf,.json"
                multiple
                className="cs-hidden-input"
                aria-label="添加参考文件"
                onChange={(event) => {
                    if (event.target.files) void handleAddFiles(event.target.files);
                    event.target.value = "";
                }}
            />

            <header className="cs-hub-top">
                <Link href="/" className="cs-brand" aria-label="Canvas Studio 首页">
                    <span className="cs-brand-mark" aria-hidden="true">
                        <svg viewBox="0 0 24 24" fill="none">
                            <rect x="3" y="4" width="8" height="7" rx="2.2" fill="currentColor" fillOpacity="0.9" />
                            <rect x="13" y="7" width="8" height="6" rx="2.2" fill="currentColor" fillOpacity="0.45" />
                            <rect x="9" y="14" width="10" height="6" rx="2.2" fill="currentColor" fillOpacity="0.7" />
                            <path d="M11 7.5 H13 M17 13 V14" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                        </svg>
                    </span>
                    <span className="cs-brand-text">
                        <strong>Canvas Studio</strong>
                        <span>Infinite Canvas</span>
                    </span>
                </Link>
                <div className="cs-hub-top-right">
                    <Link href="/studio" className="cs-btn cs-btn-ghost cs-btn-top-back">
                        <ArrowLeft size={15} strokeWidth={1.8} aria-hidden="true" />
                        <span>返回创作台</span>
                    </Link>
                    <button type="button" className="cs-btn cs-btn-ghost" onClick={() => importInputRef.current?.click()}>
                        <Upload size={15} strokeWidth={1.8} aria-hidden="true" />
                        <span>导入</span>
                    </button>
                    <button type="button" className="cs-btn cs-btn-primary" onClick={handleBlank}>
                        <Plus size={15} strokeWidth={2} aria-hidden="true" />
                        <span>新建画布</span>
                    </button>
                </div>
            </header>

            <div className="cs-hub-scroll cs-scroll">
                <div className="cs-hub-bg" aria-hidden="true" />
                <main className="cs-hub-main">
                    <section className="cs-hero" aria-labelledby="cs-hero-title">
                        <div className="cs-hero-copy">
                            <p className="cs-eyebrow">
                                <span className="cs-eyebrow-dot" aria-hidden="true" />
                                无限画布
                            </p>
                            <h1 id="cs-hero-title" className="cs-hero-title">
                                把灵感，铺陈成
                                <br />
                                <span className="cs-hero-title-accent">一张无限画布</span>
                            </h1>
                            <p className="cs-hero-sub">
                                从一句提示词出发，让参考图、分镜与成片在同一张画布上自然生长。拖拽、连线、生成——像思考一样创作。
                            </p>
                            <dl className="cs-hero-stats">
                                <div>
                                    <dt>画布</dt>
                                    <dd>{loading ? "—" : String(stats.canvases).padStart(2, "0")}</dd>
                                </div>
                                <div>
                                    <dt>节点</dt>
                                    <dd>{loading ? "—" : String(stats.nodes).padStart(2, "0")}</dd>
                                </div>
                                <div>
                                    <dt>连线</dt>
                                    <dd>{loading ? "—" : String(stats.edges).padStart(2, "0")}</dd>
                                </div>
                            </dl>
                        </div>

                        <div className="cs-composer-wrap">
                            <div className="cs-composer-tabs" role="tablist" aria-label="创作模式">
                                {MODE_TABS.map((tab) => {
                                    const Icon = tab.icon;
                                    const active = mode === tab.id;
                                    return (
                                        <button
                                            key={tab.id}
                                            type="button"
                                            role="tab"
                                            aria-selected={active}
                                            className="cs-composer-tab"
                                            data-active={active}
                                            onClick={() => selectMode(tab.id)}
                                        >
                                            <Icon size={14} strokeWidth={1.7} aria-hidden="true" />
                                            <span>{tab.label}</span>
                                        </button>
                                    );
                                })}
                            </div>
                            <div
                                className="cs-composer-box"
                                data-drag={dragOver}
                                onDragOver={(event) => {
                                    event.preventDefault();
                                    setDragOver(true);
                                }}
                                onDragLeave={() => setDragOver(false)}
                                onDrop={(event) => {
                                    event.preventDefault();
                                    setDragOver(false);
                                    if (event.dataTransfer.files?.length) void handleAddFiles(event.dataTransfer.files);
                                }}
                            >
                                {dragOver ? <div className="cs-composer-drop">松开以添加参考文件</div> : null}
                                {attachments.length ? (
                                    <div className="cs-composer-attachments">
                                        {attachments.map((item) => (
                                            <span key={item.id} className="cs-attach-chip">
                                                {item.dataUrl ? (
                                                    <img src={item.dataUrl} alt="" className="cs-attach-thumb" />
                                                ) : (
                                                    <span className="cs-attach-icon" aria-hidden="true">
                                                        <Paperclip size={12} />
                                                    </span>
                                                )}
                                                <span className="cs-attach-name">{item.name}</span>
                                                <button
                                                    type="button"
                                                    aria-label={`移除参考 ${item.name}`}
                                                    onClick={() => setAttachments((previous) => previous.filter((entry) => entry.id !== item.id))}
                                                >
                                                    <X size={12} strokeWidth={2} />
                                                </button>
                                            </span>
                                        ))}
                                    </div>
                                ) : null}
                                <textarea
                                    ref={textareaRef}
                                    className="cs-composer-input cs-scroll"
                                    rows={4}
                                    value={prompt}
                                    aria-label="描述你想创作的内容"
                                    placeholder={COMPOSER_PLACEHOLDER[mode]}
                                    onChange={(event) => setPrompt(event.target.value)}
                                    onKeyDown={(event) => {
                                        if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                                            event.preventDefault();
                                            handleComposerSubmit();
                                        }
                                    }}
                                />
                                <div className="cs-composer-row">
                                    <div className="cs-composer-tools">
                                        <button
                                            type="button"
                                            className="cs-composer-iconbtn"
                                            aria-label="添加参考文件"
                                            title="添加参考文件（最多 4 个）"
                                            onClick={() => attachInputRef.current?.click()}
                                        >
                                            <Paperclip size={16} strokeWidth={1.7} />
                                        </button>
                                        <button
                                            type="button"
                                            className="cs-pill"
                                            title="点击切换原型模型"
                                            aria-label={`当前模型 ${model.name}，点击切换`}
                                            onClick={() => setModelIndex((index) => (index + 1) % modelList.length)}
                                        >
                                            {mode === "video" ? <Film size={13} aria-hidden="true" /> : mode === "image" ? <ImageIcon size={13} aria-hidden="true" /> : <Sparkles size={13} className="cs-ai-ink" aria-hidden="true" />}
                                            <span>{model.name}</span>
                                            <ChevronDown size={12} aria-hidden="true" />
                                        </button>
                                        {mode !== "agent" ? (
                                            <button
                                                type="button"
                                                className="cs-pill"
                                                title="点击切换画幅"
                                                aria-label={`当前画幅 ${ratio.label}，点击切换`}
                                                onClick={() => setRatioIndex((index) => (index + 1) % RATIO_OPTIONS.length)}
                                            >
                                                <span className="cs-pill-key">画幅</span>
                                                {ratio.label}
                                            </button>
                                        ) : null}
                                        <span className="cs-pill cs-pill-static">{mode === "video" ? "5–10s" : mode === "image" ? "1 张" : "3 节点起"}</span>
                                    </div>
                                    <div className="cs-composer-send-wrap">
                                        <span className="cs-composer-kbd" aria-hidden="true">⌘ ↵</span>
                                        <button
                                            type="button"
                                            className="cs-send"
                                            aria-label="开始创作"
                                            title="开始创作（原型演示，不调用付费模型）"
                                            disabled={sendDisabled || submitting}
                                            onClick={handleComposerSubmit}
                                        >
                                            {submitting ? <Loader2 size={17} className="cs-spin" aria-hidden="true" /> : <ArrowUp size={17} strokeWidth={2.1} aria-hidden="true" />}
                                        </button>
                                    </div>
                                </div>
                            </div>
                            <p className="cs-composer-foot">
                                <Sparkles size={12} aria-hidden="true" />
                                原型演示：开始创作只会创建可编辑画布，不会调用真实付费模型。
                            </p>
                        </div>
                    </section>

                    <section className="cs-section" aria-labelledby="cs-templates-title">
                        <div className="cs-section-head">
                            <div>
                                <h2 id="cs-templates-title" className="cs-section-title">
                                    从模板开始
                                </h2>
                            </div>
                            <p className="cs-section-desc">成熟的分镜与视觉结构，一键铺成可拖拽、可连线的初始画布。</p>
                        </div>
                        <div className="cs-tpl-grid">
                            {STUDIO_TEMPLATES.map((template) => (
                                <TemplateCard key={template.id} template={template} onUse={() => handleTemplate(template.id)} />
                            ))}
                        </div>
                    </section>

                    <section className="cs-section" aria-labelledby="cs-projects-title">
                        <div className="cs-section-head">
                            <div>
                                <div className="cs-section-title-row">
                                    <h2 id="cs-projects-title" className="cs-section-title">
                                        我的画布
                                    </h2>
                                    <span className="cs-count">{loading ? "…" : allItems.length}</span>
                                </div>
                            </div>
                            <div className="cs-projects-tools">
                                {hasLegacy ? (
                                    <div className="cs-seg" role="group" aria-label="筛选画布来源">
                                        {(
                                            [
                                                { id: "all", label: "全部" },
                                                { id: "local", label: "本机" },
                                                { id: "legacy", label: "旧画布" },
                                            ] as Array<{ id: FilterId; label: string }>
                                        ).map((option) => (
                                            <button
                                                key={option.id}
                                                type="button"
                                                className="cs-seg-btn"
                                                aria-pressed={filter === option.id}
                                                data-active={filter === option.id}
                                                onClick={() => setFilter(option.id)}
                                            >
                                                {option.label}
                                            </button>
                                        ))}
                                    </div>
                                ) : null}
                                <button type="button" className="cs-btn cs-btn-ghost cs-btn-sm" onClick={() => importInputRef.current?.click()}>
                                    <Upload size={14} strokeWidth={1.8} aria-hidden="true" />
                                    <span>导入 JSON</span>
                                </button>
                            </div>
                        </div>

                        {loading ? (
                            <div className="cs-project-grid" aria-label="正在加载画布">
                                {[0, 1, 2, 3].map((index) => (
                                    <div key={index} className="cs-pcard-skeleton">
                                        <div className="cs-skeleton-stage cs-shimmer" />
                                        <div className="cs-skeleton-line cs-shimmer" />
                                        <div className="cs-skeleton-line cs-skeleton-short cs-shimmer" />
                                    </div>
                                ))}
                            </div>
                        ) : allItems.length === 0 ? (
                            <div className="cs-empty">
                                <div className="cs-empty-art" aria-hidden="true">
                                    <MiniBoard nodes={[] as StudioNode[]} edges={[] as StudioEdge[]} className="cs-empty-mini" />
                                </div>
                                <div className="cs-empty-copy">
                                    <p className="cs-kicker">EMPTY CANVAS</p>
                                    <h3>第一张画布，等你落笔</h3>
                                    <p>
                                        从模板开始，或用一句提示词让画面、镜头与脚本自动铺开。画布会自动保存在本机浏览器，可随时导出为 JSON 备份。
                                    </p>
                                    <div className="cs-empty-actions">
                                        <button type="button" className="cs-btn cs-btn-primary" onClick={handleBlank}>
                                            <Plus size={15} strokeWidth={2} aria-hidden="true" />
                                            <span>新建空白画布</span>
                                        </button>
                                        {STUDIO_TEMPLATES.map((template) => (
                                            <button key={template.id} type="button" className="cs-chip-btn" onClick={() => handleTemplate(template.id)}>
                                                <span>{template.name}</span>
                                                <ArrowUpRight size={13} strokeWidth={1.8} aria-hidden="true" />
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        ) : items.length === 0 ? (
                            <div className="cs-empty cs-empty-filter">
                                <p>当前筛选下没有画布。</p>
                                <button type="button" className="cs-chip-btn" onClick={() => setFilter("all")}>
                                    查看全部画布
                                </button>
                            </div>
                        ) : (
                            <div className="cs-project-grid">
                                <button type="button" className="cs-new-tile" onClick={handleBlank} aria-label="新建空白画布">
                                    <span className="cs-new-tile-icon" aria-hidden="true">
                                        <Plus size={20} strokeWidth={1.8} />
                                    </span>
                                    <span className="cs-new-tile-text">
                                        <strong>新建空白画布</strong>
                                        <small>从一张空画布开始，可随时选用模板</small>
                                    </span>
                                </button>
                                {items.map((item) => (
                                    <HubProjectCard
                                        key={item.project.id}
                                        item={item}
                                        pendingDelete={pendingDeleteId === item.project.id}
                                        onOpen={(id) => router.push(`/canvas/${id}`)}
                                        onRename={openRename}
                                        onDuplicate={handleDuplicate}
                                        onExport={handleExport}
                                        onDelete={setDeleteTarget}
                                    />
                                ))}
                            </div>
                        )}
                    </section>
                </main>

                <footer className="cs-hub-foot">
                    <p>
                        画布视觉与交互参照{" "}
                        <a href="https://github.com/QuantumNous/new-api" target="_blank" rel="noreferrer">
                            videvo Canvas Studio
                        </a>{" "}
                        重做，修改于 2026-12-16；原型数据仅保存在本机浏览器。
                    </p>
                    <p>
                        Frontend design and development by{" "}
                        <a href="https://github.com/QuantumNous/new-api" target="_blank" rel="noreferrer">
                            New API contributors
                        </a>
                        . AGPLv3 许可与第三方声明见项目 NOTICE / LICENSE。
                    </p>
                </footer>
            </div>

            <StudioModal
                open={Boolean(renameTarget)}
                title="重命名画布"
                description="给这张画布一个容易辨认的名字，保存后立即生效。"
                onClose={() => setRenameTarget(null)}
                footer={
                    <>
                        <button type="button" className="cs-btn cs-btn-ghost" onClick={() => setRenameTarget(null)}>
                            取消
                        </button>
                        <button type="button" className="cs-btn cs-btn-primary" disabled={!renameDraft.trim()} onClick={commitRename}>
                            保存
                        </button>
                    </>
                }
            >
                <label className="cs-field">
                    <span>画布名称</span>
                    <input
                        ref={renameInputRef}
                        className="cs-input"
                        value={renameDraft}
                        maxLength={80}
                        placeholder="输入画布名称"
                        onChange={(event) => setRenameDraft(event.target.value)}
                        onKeyDown={(event) => {
                            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                                event.preventDefault();
                                commitRename();
                            }
                        }}
                    />
                </label>
            </StudioModal>

            <StudioModal
                open={Boolean(deleteTarget)}
                title="删除这张画布？"
                description={deleteTarget ? `「${deleteTarget.project.title}」将从画布库移除，此操作不可撤销（旧版云端备份不受影响）。` : undefined}
                onClose={() => { if (!deleting) setDeleteTarget(null); }}
                footer={
                    <>
                        <button type="button" className="cs-btn cs-btn-ghost" disabled={deleting} onClick={() => setDeleteTarget(null)}>
                            取消
                        </button>
                        <button type="button" className="cs-btn cs-btn-danger" disabled={deleting} onClick={() => void confirmDelete()}>
                            {deleting ? <Loader2 size={14} className="cs-spin" aria-hidden="true" /> : <Trash2 size={14} strokeWidth={1.8} aria-hidden="true" />}
                            <span>{deleting ? "删除中…" : "确认删除"}</span>
                        </button>
                    </>
                }
            />

            {toast ? (
                <div className="cs-toast" role="status">
                    {toast}
                </div>
            ) : null}
        </div>
    );
}

function dataUrlNotice(items: StudioAttachment[]): string {
    const lost = items.filter((item) => !item.dataUrl && isStudioImageFile(item.name)).length;
    if (lost > 0) return `已添加 ${items.length} 个参考（${lost} 个大图仅保留文件名占位）`;
    return `已添加 ${items.length} 个参考文件`;
}

function TemplateCard({ template, onUse }: { template: (typeof STUDIO_TEMPLATES)[number]; onUse: () => void }) {
    const [preview] = useState(() => buildTemplateGraph(template.id));
    return (
        <article className="cs-tpl-card" data-accent={template.accent}>
            <button type="button" className="cs-tpl-preview" onClick={onUse} aria-label={`使用模板 ${template.name}`}>
                <MiniBoard nodes={preview.nodes} edges={preview.edges} className="cs-tpl-mini" title={template.name} />
                <span className="cs-tpl-badge">{template.badge}</span>
                <span className="cs-tpl-preview-action" aria-hidden="true">
                    <ArrowUpRight size={15} strokeWidth={1.9} />
                </span>
            </button>
            <div className="cs-tpl-body">
                <div className="cs-tpl-title-row">
                    <h3>{template.name}</h3>
                    <span>{template.english}</span>
                </div>
                <p>{template.description}</p>
                <button type="button" className="cs-tpl-use" onClick={onUse}>
                    <span>使用模板</span>
                    <ArrowUpRight size={14} strokeWidth={1.9} aria-hidden="true" />
                </button>
            </div>
        </article>
    );
}

type HubProjectCardProps = {
    item: HubItem;
    pendingDelete: boolean;
    onOpen: (id: string) => void;
    onRename: (item: HubItem) => void;
    onDuplicate: (item: HubItem) => void;
    onExport: (item: HubItem) => void;
    onDelete: (item: HubItem) => void;
};

function HubProjectCard({ item, pendingDelete, onOpen, onRename, onDuplicate, onExport, onDelete }: HubProjectCardProps) {
    const { project, legacy } = item;
    const imageCount = project.nodes.filter((node) => node.kind === "image").length;
    const videoCount = project.nodes.filter((node) => node.kind === "video").length;
    return (
        <article className="cs-pcard" data-pending={pendingDelete}>
            <button type="button" className="cs-pcard-stage" onClick={() => onOpen(project.id)} aria-label={`打开画布：${project.title}`}>
                <MiniBoard nodes={project.nodes} edges={project.edges} className="cs-pcard-mini" title={project.title} />
                <span className="cs-pcard-badge">{legacy ? "旧画布" : "本机"}</span>
                <span className="cs-pcard-open" aria-hidden="true">
                    <ArrowUpRight size={16} strokeWidth={1.9} />
                </span>
            </button>
            <div className="cs-pcard-body">
                <div className="cs-pcard-text">
                    <h3 className="cs-pcard-title" title={project.title}>
                        {project.title}
                    </h3>
                    <p className="cs-pcard-meta">
                        <span>{project.nodes.length} 个节点</span>
                        <i aria-hidden="true" />
                        <span>{formatRelativeTime(project.updatedAt)}</span>
                        {imageCount + videoCount > 0 ? (
                            <>
                                <i aria-hidden="true" />
                                <span>
                                    {imageCount} 图 · {videoCount} 视频
                                </span>
                            </>
                        ) : null}
                    </p>
                </div>
                <div className="cs-pcard-actions">
                    <button type="button" className="cs-icon-btn" aria-label={`重命名 ${project.title}`} title="重命名" onClick={() => onRename(item)}>
                        <Pencil size={14} strokeWidth={1.7} />
                    </button>
                    <button type="button" className="cs-icon-btn" aria-label={`复制 ${project.title}`} title="创建副本" onClick={() => onDuplicate(item)}>
                        <Copy size={14} strokeWidth={1.7} />
                    </button>
                    <button type="button" className="cs-icon-btn" aria-label={`导出 ${project.title}`} title="导出 JSON" onClick={() => onExport(item)}>
                        <Download size={14} strokeWidth={1.7} />
                    </button>
                    <button type="button" className="cs-icon-btn cs-icon-btn-danger" aria-label={`删除 ${project.title}`} title="删除" onClick={() => onDelete(item)}>
                        <Trash2 size={14} strokeWidth={1.7} />
                    </button>
                </div>
            </div>
        </article>
    );
}
