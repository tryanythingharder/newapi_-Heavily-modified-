/*
 * Canvas Studio Next — prototype rebuilt for infinite-canvas, 2026-12-16.
 * Floating chrome structure adapted from videvo-canvas-source Canvas Studio floating-chrome.tsx
 * (Copyright (C) 2023-2026 QuantumNous, AGPL-3.0-or-later; see project NOTICE).
 */
"use client";

import { useState } from "react";
import {
    ArrowLeft,
    Check,
    CheckCircle2,
    ChevronDown,
    CircleAlert,
    CircleHelp,
    Clock,
    Copy,
    Download,
    FolderOpen,
    Grid2x2,
    Hand,
    Image as ImageIcon,
    ListTodo,
    Loader2,
    Map as MapIcon,
    Maximize2,
    Minus,
    MousePointer2,
    PanelLeftClose,
    PanelLeftOpen,
    Pencil,
    Plus,
    Redo2,
    Settings2,
    Share2,
    Sparkles,
    Trash2,
    Type,
    Undo2,
    Upload,
    Video,
} from "lucide-react";

import type { StudioBackgroundMode, StudioProject } from "../types";

export type TopBarTask = {
    id: string;
    title: string;
    detail: string;
    status: "running" | "done" | "queued";
};

type TopBarProps = {
    project: StudioProject;
    recentProjects: Array<{ id: string; title: string; nodeCount: number }>;
    tasks: TopBarTask[];
    drawer: "agent" | "library" | null;
    libraryTab: "canvas" | "library";
    settings: { backgroundMode: StudioBackgroundMode; showEdges: boolean; minimapOpen: boolean };
    onBack: () => void;
    onOpenProject: (id: string) => void;
    onNewProject: () => void;
    onRenameProject: () => void;
    onDuplicateProject: () => void;
    onExportProject: () => void;
    onDeleteProject: () => void;
    onShare: () => void;
    onToggleAgent: () => void;
    onToggleLibrary: () => void;
    onBackgroundMode: (mode: StudioBackgroundMode) => void;
    onToggleEdges: () => void;
    onToggleMinimap: () => void;
    onOpenShortcuts: () => void;
};

/** Top floating chrome: breadcrumb + project menu, right-side Agent / assets / tasks / share / settings. */
export function TopBar(props: TopBarProps) {
    const { project, drawer, libraryTab, settings, tasks } = props;
    const [menu, setMenu] = useState<"project" | "tasks" | "settings" | null>(null);
    const runningTasks = tasks.filter((task) => task.status === "running").length;
    const close = () => setMenu(null);

    return (
        <>
            {menu ? <button type="button" className="cs-menu-catcher" aria-label="关闭弹出菜单" onClick={close} /> : null}
            <header className="cs-topbar">
                <div className="cs-topbar-left">
                    <button type="button" className="cs-icon-btn cs-back-btn" aria-label="返回画布库" title="返回画布库" onClick={props.onBack}>
                        <ArrowLeft size={17} strokeWidth={1.8} aria-hidden="true" />
                    </button>
                    <nav className="cs-breadcrumb" aria-label="项目路径">
                        <button type="button" className="cs-crumb-link cs-crumb-hide-sm" onClick={props.onBack}>
                            画布库
                        </button>
                        <span className="cs-crumb-sep cs-crumb-hide-sm" aria-hidden="true">
                            /
                        </span>
                        <button
                            type="button"
                            className="cs-project-title"
                            title="点击打开项目菜单，双击重命名"
                            aria-haspopup="menu"
                            aria-expanded={menu === "project"}
                            onClick={() => setMenu(menu === "project" ? null : "project")}
                            onDoubleClick={(event) => {
                                event.preventDefault();
                                close();
                                props.onRenameProject();
                            }}
                        >
                            <span className="cs-project-title-text">{project.title}</span>
                            <ChevronDown size={13} strokeWidth={1.8} aria-hidden="true" />
                        </button>
                    </nav>
                    <span className="cs-topbar-save" title="修改会自动保存在本机浏览器（localStorage）">
                        <span className="cs-save-dot" aria-hidden="true" />
                        <span className="cs-topbar-save-text">
                            已保存到本机 · {project.nodes.length} 张卡片
                        </span>
                    </span>

                    {menu === "project" ? (
                        <div className="cs-menu cs-project-menu" role="menu" aria-label="项目菜单">
                            <button type="button" role="menuitem" className="cs-menu-item" onClick={() => { close(); props.onNewProject(); }}>
                                <Plus size={14} strokeWidth={1.7} aria-hidden="true" />
                                <span>新建画布</span>
                            </button>
                            <button type="button" role="menuitem" className="cs-menu-item" onClick={() => { close(); props.onRenameProject(); }}>
                                <Pencil size={14} strokeWidth={1.7} aria-hidden="true" />
                                <span>重命名当前项目</span>
                            </button>
                            <button type="button" role="menuitem" className="cs-menu-item" onClick={() => { close(); props.onDuplicateProject(); }}>
                                <Copy size={14} strokeWidth={1.7} aria-hidden="true" />
                                <span>创建副本</span>
                            </button>
                            <button type="button" role="menuitem" className="cs-menu-item" onClick={() => { close(); props.onExportProject(); }}>
                                <Download size={14} strokeWidth={1.7} aria-hidden="true" />
                                <span>导出 JSON 备份</span>
                            </button>
                            <div className="cs-menu-sep" />
                            <div className="cs-menu-label">最近项目</div>
                            <div className="cs-menu-list cs-scroll">
                                {props.recentProjects.length ? (
                                    props.recentProjects.map((item) => {
                                        const current = item.id === project.id;
                                        return (
                                            <button
                                                key={item.id}
                                                type="button"
                                                role="menuitem"
                                                className="cs-menu-item cs-menu-project"
                                                data-current={current}
                                                onClick={() => { close(); if (!current) props.onOpenProject(item.id); }}
                                            >
                                                <Check size={14} strokeWidth={1.8} className={current ? "cs-opacity-on" : "cs-opacity-off"} aria-hidden="true" />
                                                <span className="cs-menu-project-name">{item.title}</span>
                                                <span className="cs-menu-project-count">{item.nodeCount}</span>
                                            </button>
                                        );
                                    })
                                ) : (
                                    <p className="cs-menu-empty">还没有其它画布</p>
                                )}
                            </div>
                            <div className="cs-menu-sep" />
                            <button type="button" role="menuitem" className="cs-menu-item cs-menu-item-danger" onClick={() => { close(); props.onDeleteProject(); }}>
                                <Trash2 size={14} strokeWidth={1.7} aria-hidden="true" />
                                <span>删除项目</span>
                            </button>
                        </div>
                    ) : null}
                </div>

                <div className="cs-topbar-right">
                    <button
                        type="button"
                        className="cs-top-btn"
                        data-active={menu === "tasks"}
                        aria-label="任务"
                        aria-haspopup="menu"
                        aria-expanded={menu === "tasks"}
                        title="任务"
                        onClick={() => setMenu(menu === "tasks" ? null : "tasks")}
                    >
                        <ListTodo size={15} strokeWidth={1.7} aria-hidden="true" />
                        <span className="cs-top-btn-text">任务</span>
                        {runningTasks > 0 ? <span className="cs-top-btn-dot" aria-hidden="true" /> : null}
                    </button>
                    <button type="button" className="cs-top-btn cs-top-hide-sm" aria-label="分享画布链接" title="复制画布链接" onClick={() => { close(); props.onShare(); }}>
                        <Share2 size={15} strokeWidth={1.7} aria-hidden="true" />
                        <span className="cs-top-btn-text">分享</span>
                    </button>
                    <button
                        type="button"
                        className="cs-top-btn"
                        data-active={menu === "settings"}
                        aria-label="画布设置"
                        aria-haspopup="menu"
                        aria-expanded={menu === "settings"}
                        title="画布设置"
                        onClick={() => setMenu(menu === "settings" ? null : "settings")}
                    >
                        <Settings2 size={15} strokeWidth={1.7} aria-hidden="true" />
                        <span className="cs-top-btn-text cs-top-hide-sm">设置</span>
                    </button>
                    <span className="cs-topbar-divider" aria-hidden="true" />
                    <button
                        type="button"
                        className="cs-top-pill cs-top-pill-library"
                        data-active={drawer === "library"}
                        aria-pressed={drawer === "library"}
                        aria-label="打开资产库"
                        title="资产库"
                        onClick={() => { close(); props.onToggleLibrary(); }}
                    >
                        <FolderOpen size={15} strokeWidth={1.7} aria-hidden="true" />
                        <span className="cs-top-pill-text">资产{drawer === "library" && libraryTab === "library" ? "" : ""}</span>
                    </button>
                    <button
                        type="button"
                        className="cs-top-pill cs-top-pill-agent"
                        data-active={drawer === "agent"}
                        aria-pressed={drawer === "agent"}
                        aria-label="打开 Director Agent"
                        title="Director Agent"
                        onClick={() => { close(); props.onToggleAgent(); }}
                    >
                        <Sparkles size={15} className="cs-ai-ink" strokeWidth={1.8} aria-hidden="true" />
                        <span className="cs-top-pill-text">Agent</span>
                    </button>

                    {menu === "tasks" ? (
                        <div className="cs-menu cs-top-pop cs-tasks-pop" role="menu" aria-label="任务列表">
                            <div className="cs-pop-head">
                                <strong>画布任务</strong>
                                <span>{runningTasks ? `${runningTasks} 个进行中` : "原型演示"}</span>
                            </div>
                            {tasks.length ? (
                                <ul className="cs-task-list">
                                    {tasks.slice(0, 8).map((task) => (
                                        <li key={task.id} className="cs-task-row" data-status={task.status}>
                                            <span className="cs-task-icon" aria-hidden="true">
                                                {task.status === "running" ? <Loader2 size={14} className="cs-spin" /> : task.status === "done" ? <CheckCircle2 size={14} /> : <Clock size={14} />}
                                            </span>
                                            <span className="cs-task-copy">
                                                <strong>{task.title}</strong>
                                                <small>{task.detail}</small>
                                            </span>
                                            <span className="cs-task-status">
                                                {task.status === "running" ? "进行中" : task.status === "done" ? "已完成" : "排队中"}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            ) : (
                                <div className="cs-pop-empty">
                                    <CircleAlert size={20} strokeWidth={1.4} aria-hidden="true" />
                                    <p>暂无任务</p>
                                    <span>选中卡片后用底部提示词条模拟生成，任务会显示在这里。</span>
                                </div>
                            )}
                        </div>
                    ) : null}

                    {menu === "settings" ? (
                        <div className="cs-menu cs-top-pop cs-settings-pop" role="menu" aria-label="画布设置">
                            <div className="cs-pop-head">
                                <strong>画布设置</strong>
                                <span>仅影响当前画布</span>
                            </div>
                            <div className="cs-pop-section">
                                <span className="cs-pop-label">画布背景</span>
                                <div className="cs-seg cs-seg-full" role="group" aria-label="画布背景">
                                    {(
                                        [
                                            { id: "dots", label: "点阵" },
                                            { id: "lines", label: "网格" },
                                            { id: "blank", label: "纯黑" },
                                        ] as Array<{ id: StudioBackgroundMode; label: string }>
                                    ).map((option) => (
                                        <button
                                            key={option.id}
                                            type="button"
                                            className="cs-seg-btn"
                                            data-active={settings.backgroundMode === option.id}
                                            aria-pressed={settings.backgroundMode === option.id}
                                            onClick={() => props.onBackgroundMode(option.id)}
                                        >
                                            {option.label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                            <div className="cs-pop-section">
                                <button type="button" className="cs-switch-row" role="switch" aria-checked={settings.showEdges} onClick={props.onToggleEdges}>
                                    <span>显示连线</span>
                                    <span className="cs-switch" data-on={settings.showEdges} aria-hidden="true">
                                        <i />
                                    </span>
                                </button>
                                <button type="button" className="cs-switch-row" role="switch" aria-checked={settings.minimapOpen} onClick={props.onToggleMinimap}>
                                    <span>显示小地图</span>
                                    <span className="cs-switch" data-on={settings.minimapOpen} aria-hidden="true">
                                        <i />
                                    </span>
                                </button>
                            </div>
                            <div className="cs-menu-sep" />
                            <button type="button" role="menuitem" className="cs-menu-item" onClick={() => { close(); props.onOpenShortcuts(); }}>
                                <CircleHelp size={14} strokeWidth={1.7} aria-hidden="true" />
                                <span>键盘快捷键</span>
                            </button>
                        </div>
                    ) : null}
                </div>
            </header>
        </>
    );
}

type ToolRailProps = {
    tool: "select" | "pan";
    collapsed: boolean;
    canUndo: boolean;
    canRedo: boolean;
    canDelete: boolean;
    onSelectTool: (tool: "select" | "pan") => void;
    onAdd: (kind: "text" | "image" | "video") => void;
    onUpload: () => void;
    onUndo: () => void;
    onRedo: () => void;
    onDelete: () => void;
    onToggleCollapse: () => void;
};

/** Left vertical tool rail (collapses / becomes a horizontally scrollable strip on narrow screens). */
export function ToolRail({
    tool,
    collapsed,
    canUndo,
    canRedo,
    canDelete,
    onSelectTool,
    onAdd,
    onUpload,
    onUndo,
    onRedo,
    onDelete,
    onToggleCollapse,
}: ToolRailProps) {
    return (
        <nav className="cs-rail cs-panel nodrag nopan" aria-label="画布工具" data-collapsed={collapsed}>
            <button type="button" className="cs-rail-btn cs-rail-toggle" aria-label={collapsed ? "展开工具条" : "收起工具条"} title={collapsed ? "展开工具条" : "收起工具条"} aria-expanded={!collapsed} onClick={onToggleCollapse}>
                {collapsed ? <PanelLeftOpen size={18} strokeWidth={1.7} aria-hidden="true" /> : <PanelLeftClose size={18} strokeWidth={1.7} aria-hidden="true" />}
            </button>
            <button type="button" className="cs-rail-btn" data-active={tool === "select"} data-tip="选择 (V)" aria-label="选择工具" aria-pressed={tool === "select"} onClick={() => onSelectTool("select")}>
                <MousePointer2 size={18} strokeWidth={1.7} aria-hidden="true" />
            </button>
            <button type="button" className="cs-rail-btn" data-active={tool === "pan"} data-tip="抓手 (H)" aria-label="抓手工具" aria-pressed={tool === "pan"} onClick={() => onSelectTool("pan")}>
                <Hand size={18} strokeWidth={1.7} aria-hidden="true" />
            </button>
            <span className="cs-rail-sep" aria-hidden="true" />
            <button type="button" className="cs-rail-btn" data-tip="添加文本 (T)" aria-label="添加文本卡片" onClick={() => onAdd("text")}>
                <Type size={18} strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button type="button" className="cs-rail-btn" data-tip="添加图片 (I)" aria-label="添加图片卡片" onClick={() => onAdd("image")}>
                <ImageIcon size={18} strokeWidth={1.7} aria-hidden="true" />
            </button>
            <button type="button" className="cs-rail-btn" data-tip="添加视频 (M)" aria-label="添加视频卡片" onClick={() => onAdd("video")}>
                <Video size={18} strokeWidth={1.7} aria-hidden="true" />
            </button>
            <button type="button" className="cs-rail-btn" data-tip="上传素材" aria-label="上传图片或视频" onClick={onUpload}>
                <Upload size={18} strokeWidth={1.7} aria-hidden="true" />
            </button>
            <span className="cs-rail-sep" aria-hidden="true" />
            <button type="button" className="cs-rail-btn" data-tip="撤销 (⌘Z)" aria-label="撤销" disabled={!canUndo} onClick={onUndo}>
                <Undo2 size={18} strokeWidth={1.7} aria-hidden="true" />
            </button>
            <button type="button" className="cs-rail-btn" data-tip="重做 (⇧⌘Z)" aria-label="重做" disabled={!canRedo} onClick={onRedo}>
                <Redo2 size={18} strokeWidth={1.7} aria-hidden="true" />
            </button>
            <span className="cs-rail-sep" aria-hidden="true" />
            <button type="button" className="cs-rail-btn cs-rail-danger" data-tip="删除所选 (Del)" aria-label="删除所选卡片" disabled={!canDelete} onClick={onDelete}>
                <Trash2 size={18} strokeWidth={1.7} aria-hidden="true" />
            </button>
        </nav>
    );
}

type BottomDockProps = {
    backgroundMode: StudioBackgroundMode;
    showEdges: boolean;
    minimapOpen: boolean;
    onCycleBackground: () => void;
    onToggleEdges: () => void;
    onToggleMinimap: () => void;
    onOpenShortcuts: () => void;
};

/** Bottom-left compact dock: background, minimap, connections, shortcuts. */
export function BottomDock({ backgroundMode, showEdges, minimapOpen, onCycleBackground, onToggleEdges, onToggleMinimap, onOpenShortcuts }: BottomDockProps) {
    const bgLabel = backgroundMode === "dots" ? "点阵" : backgroundMode === "lines" ? "网格" : "纯黑";
    return (
        <div className="cs-dock nodrag nopan" role="toolbar" aria-label="画布视图">
            <button type="button" className="cs-dock-btn" aria-label={`切换画布背景（当前：${bgLabel}）`} data-tip={`切换背景 · ${bgLabel}`} title={`切换画布背景（当前：${bgLabel}）`} onClick={onCycleBackground}>
                <Grid2x2 size={15} strokeWidth={1.7} aria-hidden="true" />
            </button>
            <button type="button" className="cs-dock-btn" data-active={minimapOpen} aria-pressed={minimapOpen} aria-label="切换小地图" data-tip="小地图" title="切换小地图" onClick={onToggleMinimap}>
                <MapIcon size={15} strokeWidth={1.7} aria-hidden="true" />
            </button>
            <button type="button" className="cs-dock-btn" data-active={showEdges} aria-pressed={showEdges} aria-label="显示或隐藏连线" data-tip="显示连线" title="显示连线" onClick={onToggleEdges}>
                <Share2 size={14} strokeWidth={1.7} aria-hidden="true" />
            </button>
            <span className="cs-dock-sep" aria-hidden="true" />
            <button type="button" className="cs-dock-btn cs-dock-hide-sm" aria-label="键盘快捷键" data-tip="快捷键 (?)" title="键盘快捷键 (?)" onClick={onOpenShortcuts}>
                <CircleHelp size={15} strokeWidth={1.7} aria-hidden="true" />
            </button>
        </div>
    );
}

type ZoomClusterProps = {
    zoom: number;
    onZoomIn: () => void;
    onZoomOut: () => void;
    onResetZoom: () => void;
    onFitView: () => void;
};

/** Bottom-right zoom controls + fit view. */
export function ZoomCluster({ zoom, onZoomIn, onZoomOut, onResetZoom, onFitView }: ZoomClusterProps) {
    return (
        <div className="cs-zoom-cluster cs-panel nodrag nopan" role="toolbar" aria-label="缩放与适应画布">
            <button type="button" className="cs-dock-btn" aria-label="缩小" data-tip="缩小 (-)" title="缩小" onClick={onZoomOut}>
                <Minus size={15} strokeWidth={1.8} aria-hidden="true" />
            </button>
            <button type="button" className="cs-zoom-value" aria-label={`当前缩放 ${Math.round(zoom * 100)}%，点击重置为 100%`} title="重置为 100%" onClick={onResetZoom}>
                {Math.round(zoom * 100)}%
            </button>
            <button type="button" className="cs-dock-btn" aria-label="放大" data-tip="放大 (+)" title="放大" onClick={onZoomIn}>
                <Plus size={15} strokeWidth={1.8} aria-hidden="true" />
            </button>
            <span className="cs-dock-sep" aria-hidden="true" />
            <button type="button" className="cs-dock-btn" aria-label="适应画布" data-tip="适应画布 (F)" title="适应画布" onClick={onFitView}>
                <Maximize2 size={14} strokeWidth={1.8} aria-hidden="true" />
            </button>
        </div>
    );
}

type AgentPillProps = {
    visible: boolean;
    onOpen: () => void;
};

/** Bottom-right floating AI trigger, mirrors the reference "Chat with AI" pill. */
export function AgentPill({ visible, onOpen }: AgentPillProps) {
    if (!visible) return null;
    return (
        <button type="button" className="cs-agent-pill cs-panel nodrag nopan" onClick={onOpen} aria-label="与 AI 对话">
            <Sparkles size={15} className="cs-ai-ink" strokeWidth={1.8} aria-hidden="true" />
            <span>与 AI 对话</span>
        </button>
    );
}
