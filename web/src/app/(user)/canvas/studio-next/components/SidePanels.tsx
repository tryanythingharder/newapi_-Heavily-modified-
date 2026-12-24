/*
 * Canvas Studio Next — prototype rebuilt for infinite-canvas, 2026-12-16.
 * Drawer layout adapted from videvo-canvas-source Canvas Studio agent/library drawers
 * (Copyright (C) 2023-2026 QuantumNous, AGPL-3.0-or-later; see project NOTICE).
 */
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
    ArrowUp,
    FolderOpen,
    Image as ImageIcon,
    Layers,
    Loader2,
    MessageSquarePlus,
    Music2,
    Plus,
    Search,
    Sparkles,
    Type,
    Video,
    X,
} from "lucide-react";

import { AGENT_MODELS, AGENT_SUGGESTIONS, findModelName } from "../presets";
import { formatClockTime, truncateText } from "../format";
import type { StudioChatMessage, StudioNode, StudioThumbPreset } from "../types";
import { Thumb } from "./Thumb";

export type LibraryAsset = {
    id: string;
    title: string;
    kind: "image" | "video";
    thumb: StudioThumbPreset;
    note: string;
    prompt: string;
};

export const LIBRARY_ASSETS: LibraryAsset[] = [
    { id: "lib-dune", title: "晨雾茶山", kind: "image", thumb: "dune", note: "品牌主视觉 · 3:4", prompt: "晨雾中的茶山与粗陶茶器，暖金日出逆光，东方极简品牌主视觉" },
    { id: "lib-ocean", title: "冷海雾光", kind: "video", thumb: "ocean", note: "开场空镜 · 5s", prompt: "清晨冷色调海面雾气流动，镜头缓慢横移，极简空镜" },
    { id: "lib-neon", title: "霓虹夜行", kind: "video", thumb: "neon", note: "城市夜景 · 8s", prompt: "雨夜霓虹街头，手持跟拍穿过人群，青洋红对撞光影" },
    { id: "lib-studio", title: "白棚静物", kind: "image", thumb: "studio", note: "商品收束 · 4:3", prompt: "白棚静物摄影，产品居中，大面积留白，柔和顶光" },
    { id: "lib-forest", title: "松林苔色", kind: "image", thumb: "forest", note: "场景氛围 · 4:3", prompt: "湿润苔藓与松林深处，晨光穿过树冠，深绿色调" },
    { id: "lib-rose", title: "柔粉花影", kind: "image", thumb: "rose", note: "社媒素材 · 1:1", prompt: "柔粉花瓣与玻璃香水瓶，柔光特写，干净背景" },
    { id: "lib-ice", title: "冰川玻璃", kind: "image", thumb: "ice", note: "质感参考 · 1:1", prompt: "冰川蓝玻璃折射冷光，水珠与雾面质感，微距特写" },
    { id: "lib-ember", title: "余烬暖调", kind: "video", thumb: "ember", note: "结尾标版 · 5s", prompt: "夜色城市天台，logo 随暖橙余烬光缓缓亮起，缓慢拉远" },
];

function nodeKindLabel(node: StudioNode): string {
    if (node.kind === "text") return "文本";
    if (node.kind === "video") return "视频";
    if (node.kind === "audio") return "音频";
    return "图片";
}

function NodeKindIcon({ kind }: { kind: StudioNode["kind"] }) {
    if (kind === "text") return <Type size={13} strokeWidth={1.8} aria-hidden="true" />;
    if (kind === "image") return <ImageIcon size={13} strokeWidth={1.8} aria-hidden="true" />;
    if (kind === "video") return <Video size={13} strokeWidth={1.8} aria-hidden="true" />;
    return <Music2 size={13} strokeWidth={1.8} aria-hidden="true" />;
}

type LibraryDrawerProps = {
    open: boolean;
    tab: "canvas" | "library";
    onTabChange: (tab: "canvas" | "library") => void;
    onClose: () => void;
    nodes: StudioNode[];
    onInsert: (asset: LibraryAsset) => void;
    onFocusNode: (id: string) => void;
};

/** Right-side asset drawer: this canvas's cards + a reusable prototype asset library. */
export function LibraryDrawer({ open, tab, onTabChange, onClose, nodes, onInsert, onFocusNode }: LibraryDrawerProps) {
    const [query, setQuery] = useState("");
    const keyword = query.trim().toLowerCase();

    const filteredNodes = useMemo(
        () => nodes.filter((node) => !keyword || node.title.toLowerCase().includes(keyword) || (node.prompt ?? "").toLowerCase().includes(keyword)),
        [nodes, keyword],
    );
    const filteredAssets = useMemo(
        () => LIBRARY_ASSETS.filter((asset) => !keyword || asset.title.toLowerCase().includes(keyword) || asset.note.toLowerCase().includes(keyword)),
        [keyword],
    );

    if (!open) return null;

    return (
        <aside className="cs-drawer cs-library-drawer cs-menu nodrag nopan nowheel" aria-label="资产库">
            <div className="cs-drawer-head">
                <div className="cs-drawer-head-title">
                    <FolderOpen size={16} strokeWidth={1.7} aria-hidden="true" />
                    <span>资产库</span>
                    <span className="cs-drawer-badge">原型</span>
                </div>
                <button type="button" className="cs-icon-btn" aria-label="关闭资产库" title="关闭 (Esc)" onClick={onClose}>
                    <X size={16} strokeWidth={1.8} />
                </button>
            </div>

            <div className="cs-drawer-tabs" role="tablist" aria-label="资产库分区">
                <button type="button" role="tab" aria-selected={tab === "canvas"} className="cs-drawer-tab" data-active={tab === "canvas"} onClick={() => onTabChange("canvas")}>
                    <Layers size={13} strokeWidth={1.7} aria-hidden="true" />
                    <span>本画布</span>
                    <em>{nodes.length}</em>
                </button>
                <button type="button" role="tab" aria-selected={tab === "library"} className="cs-drawer-tab" data-active={tab === "library"} onClick={() => onTabChange("library")}>
                    <FolderOpen size={13} strokeWidth={1.7} aria-hidden="true" />
                    <span>素材库</span>
                    <em>{LIBRARY_ASSETS.length}</em>
                </button>
            </div>

            <div className="cs-drawer-search">
                <Search size={14} strokeWidth={1.8} aria-hidden="true" />
                <input
                    type="search"
                    value={query}
                    placeholder={tab === "canvas" ? "搜索画布上的卡片…" : "搜索素材或提示词…"}
                    aria-label={tab === "canvas" ? "搜索画布上的卡片" : "搜索素材"}
                    onChange={(event) => setQuery(event.target.value)}
                />
            </div>

            <div className="cs-drawer-body cs-scroll">
                {tab === "canvas" ? (
                    filteredNodes.length ? (
                        <ul className="cs-lib-list">
                            {filteredNodes.map((node) => (
                                <li key={node.id}>
                                    <button type="button" className="cs-lib-row" onClick={() => onFocusNode(node.id)} title={`定位到 ${node.title}`}>
                                        {node.kind === "text" ? (
                                            <span className="cs-lib-row-texticon" aria-hidden="true">
                                                <NodeKindIcon kind={node.kind} />
                                            </span>
                                        ) : (
                                            <Thumb preset={node.thumb} mediaUrl={node.mediaUrl} kind={node.kind} showPlay={false} className="cs-lib-row-thumb" />
                                        )}
                                        <span className="cs-lib-row-copy">
                                            <strong>{node.title}</strong>
                                            <small>
                                                {nodeKindLabel(node)} · {node.status === "generating" ? "生成中" : node.status === "idle" ? "待生成" : node.status === "failed" ? "失败" : node.kind === "text" ? `${node.text?.length ?? 0} 字` : "已完成"}
                                            </small>
                                        </span>
                                        <span className="cs-lib-row-action">定位</span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <div className="cs-drawer-empty">
                            <Layers size={22} strokeWidth={1.4} aria-hidden="true" />
                            <p>{nodes.length ? "没有匹配的卡片" : "画布上还没有卡片"}</p>
                            <span>{nodes.length ? "换个关键词试试。" : "从左侧工具条添加文本、图片或视频卡片。"}</span>
                        </div>
                    )
                ) : filteredAssets.length ? (
                    <div className="cs-lib-grid">
                        {filteredAssets.map((asset) => (
                            <article key={asset.id} className="cs-lib-asset">
                                <button type="button" className="cs-lib-asset-hit" onClick={() => onInsert(asset)} aria-label={`插入素材：${asset.title}`} title="点击插入到画布中心">
                                    <Thumb preset={asset.thumb} kind={asset.kind} className="cs-lib-asset-thumb" />
                                    <span className="cs-lib-asset-add" aria-hidden="true">
                                        <Plus size={14} strokeWidth={2} />
                                    </span>
                                </button>
                                <div className="cs-lib-asset-meta">
                                    <strong>{asset.title}</strong>
                                    <small>{asset.note}</small>
                                </div>
                            </article>
                        ))}
                    </div>
                ) : (
                    <div className="cs-drawer-empty">
                        <FolderOpen size={22} strokeWidth={1.4} aria-hidden="true" />
                        <p>没有匹配的素材</p>
                        <span>换个关键词，或清空搜索框查看全部原型素材。</span>
                    </div>
                )}
            </div>

            <div className="cs-drawer-foot">
                <span>{tab === "canvas" ? "点击卡片可居中定位并选中" : "点击素材即可插入到当前视口中心"}</span>
            </div>
        </aside>
    );
}

type AgentDrawerProps = {
    open: boolean;
    messages: StudioChatMessage[];
    pending: boolean;
    projectTitle: string;
    selectedCount: number;
    nodeCount: number;
    modelId: string;
    onModelChange: (modelId: string) => void;
    onSend: (text: string) => void;
    onNewChat: () => void;
    onClose: () => void;
};

/** Right-side Director Agent sheet with message bubbles and a prototype composer. */
export function AgentDrawer({
    open,
    messages,
    pending,
    projectTitle,
    selectedCount,
    nodeCount,
    modelId,
    onModelChange,
    onSend,
    onNewChat,
    onClose,
}: AgentDrawerProps) {
    const [draft, setDraft] = useState("");
    const listRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLTextAreaElement>(null);

    useEffect(() => {
        if (!open) return;
        const frame = requestAnimationFrame(() => {
            const list = listRef.current;
            if (list) list.scrollTop = list.scrollHeight;
        });
        return () => cancelAnimationFrame(frame);
    }, [open, messages.length, pending]);

    useEffect(() => {
        if (!open) return;
        const frame = requestAnimationFrame(() => inputRef.current?.focus());
        return () => cancelAnimationFrame(frame);
    }, [open]);

    if (!open) return null;

    const submit = (value?: string) => {
        const text = (value ?? draft).trim();
        if (!text || pending) return;
        onSend(text);
        if (!value) setDraft("");
    };

    return (
        <aside
            className="cs-drawer cs-agent-drawer cs-sheet nodrag nopan nowheel"
            aria-label="Director Agent"
            onKeyDown={(event) => {
                if (event.key === "Escape") onClose();
                if ((event.metaKey || event.ctrlKey) && event.key === "/") {
                    event.preventDefault();
                    onClose();
                }
            }}
        >
            <div className="cs-drawer-head">
                <div className="cs-drawer-head-title">
                    <Sparkles size={16} className="cs-ai-ink" strokeWidth={1.7} aria-hidden="true" />
                    <span>Director Agent</span>
                    <span className="cs-drawer-badge">原型</span>
                </div>
                <div className="cs-drawer-head-actions">
                    <button type="button" className="cs-icon-btn" aria-label="新对话" title="重置对话" onClick={onNewChat}>
                        <MessageSquarePlus size={16} strokeWidth={1.7} />
                    </button>
                    <button type="button" className="cs-icon-btn" aria-label="关闭 Agent 抽屉" title="关闭 (Esc)" onClick={onClose}>
                        <X size={16} strokeWidth={1.8} />
                    </button>
                </div>
            </div>

            <div className="cs-agent-context">
                <span className="cs-agent-context-dot" aria-hidden="true" />
                <span className="cs-agent-context-title">{truncateText(projectTitle, 18)}</span>
                <span>· {nodeCount} 张卡片</span>
                <span>· 已选 {selectedCount} 张</span>
            </div>

            <div ref={listRef} className="cs-agent-messages cs-scroll" role="log" aria-live="polite">
                {messages.map((message) => (
                    <div key={message.id} className="cs-msg" data-role={message.role}>
                        {message.role === "assistant" ? (
                            <span className="cs-msg-avatar" aria-hidden="true">
                                <Sparkles size={12} strokeWidth={1.8} />
                            </span>
                        ) : null}
                        <div className="cs-msg-bubble">
                            <p>{message.text}</p>
                            <time>{formatClockTime(message.createdAt)}</time>
                        </div>
                    </div>
                ))}
                {pending ? (
                    <div className="cs-msg" data-role="assistant">
                        <span className="cs-msg-avatar" aria-hidden="true">
                            <Sparkles size={12} strokeWidth={1.8} />
                        </span>
                        <div className="cs-msg-bubble cs-msg-typing" aria-label="Director Agent 正在回复">
                            <Loader2 size={13} className="cs-spin" aria-hidden="true" />
                            <span>正在整理画布建议…</span>
                        </div>
                    </div>
                ) : null}
            </div>

            <div className="cs-agent-suggestions">
                {AGENT_SUGGESTIONS.map((suggestion) => (
                    <button key={suggestion} type="button" className="cs-agent-suggestion" disabled={pending} onClick={() => submit(suggestion)}>
                        {suggestion}
                    </button>
                ))}
            </div>

            <div className="cs-agent-composer">
                <textarea
                    ref={inputRef}
                    className="cs-agent-input cs-scroll"
                    rows={2}
                    value={draft}
                    placeholder="和 Director Agent 说说你想怎么调整画布…"
                    aria-label="给 Director Agent 发送消息"
                    spellCheck={false}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={(event) => {
                        if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                            event.preventDefault();
                            submit();
                        }
                    }}
                />
                <div className="cs-agent-composer-row">
                    <button
                        type="button"
                        className="cs-pill cs-agent-model"
                        title="点击切换原型 Agent 模型"
                        aria-label={`当前 Agent 模型 ${findModelName("agent", modelId)}，点击切换`}
                        onClick={() => {
                            const index = AGENT_MODELS.findIndex((item) => item.id === modelId);
                            const next = AGENT_MODELS[(index + 1) % AGENT_MODELS.length] ?? AGENT_MODELS[0];
                            onModelChange(next.id);
                        }}
                    >
                        <Sparkles size={12} className="cs-ai-ink" aria-hidden="true" />
                        <span>{findModelName("agent", modelId)}</span>
                    </button>
                    <span className="cs-agent-kbd" aria-hidden="true">Enter 发送</span>
                    <button
                        type="button"
                        className="cs-agent-send"
                        aria-label="发送消息"
                        title="发送消息"
                        disabled={!draft.trim() || pending}
                        onClick={() => submit()}
                    >
                        {pending ? <Loader2 size={15} className="cs-spin" aria-hidden="true" /> : <ArrowUp size={16} strokeWidth={2.1} aria-hidden="true" />}
                    </button>
                </div>
            </div>
        </aside>
    );
}
