"use client";

/*
 * Canvas Studio Next — prototype rebuilt for infinite-canvas, 2026-12-16.
 * Derived from videvo-canvas-source Canvas Studio (Copyright (C) 2023-2026 QuantumNous,
 * AGPL-3.0-or-later; see project NOTICE).
 */
import { Handle, NodeToolbar, Position, type Node, type NodeProps } from "@xyflow/react";
import { memo } from "react";
import {
    CircleAlert,
    Copy,
    Image as ImageIcon,
    Loader2,
    Music2,
    Pencil,
    PlaySquare,
    Trash2,
    Type,
    Video,
} from "lucide-react";

import { findModelName } from "../presets";
import { truncateText } from "../format";
import type { StudioNode, StudioNodeKind, StudioNodeStatus } from "../types";
import { Thumb } from "./Thumb";

export type StudioFlowNodeData = {
    node: StudioNode;
    onTextChange: (id: string, text: string) => void;
    onRequestRename: (id: string) => void;
    onDuplicate: (id: string) => void;
    onDelete: (id: string) => void;
};

export type StudioFlowNode = Node<StudioFlowNodeData, "studio">;

const STATUS_LABEL: Record<StudioNodeStatus, string> = {
    idle: "待生成",
    generating: "生成中",
    done: "已完成",
    failed: "生成失败",
};

export function kindIcon(kind: StudioNodeKind) {
    switch (kind) {
        case "text":
            return Type;
        case "image":
            return ImageIcon;
        case "video":
            return Video;
        default:
            return Music2;
    }
}

const StudioNodeCard = memo(function StudioNodeCard({ data, selected }: NodeProps<StudioFlowNode>) {
    const { node } = data;
    const KindIcon = kindIcon(node.kind);
    const mediaKind = node.kind === "video" ? "video" : "image";
    const textLength = node.text?.length ?? 0;

    return (
        <div className="cs-node-shell" data-selected={selected ? "true" : "false"} data-kind={node.kind}>
            <div className="cs-node-frame" aria-hidden="true" />

            <NodeToolbar nodeId={node.id} isVisible={Boolean(selected)} position={Position.Top} offset={36} className="cs-node-toolbar nodrag nopan">
                {node.kind !== "text" ? (
                    <span className="cs-node-toolbar-label">
                        <Loader2 size={11} className={node.status === "generating" ? "cs-spin" : "cs-hidden"} aria-hidden="true" />
                        {STATUS_LABEL[node.status]}
                    </span>
                ) : null}
                <button type="button" title="重命名卡片" aria-label={`重命名卡片：${node.title}`} onClick={() => data.onRequestRename(node.id)}>
                    <Pencil size={13} strokeWidth={1.8} aria-hidden="true" />
                    <span>重命名</span>
                </button>
                <button type="button" title="创建副本" aria-label={`复制卡片：${node.title}`} onClick={() => data.onDuplicate(node.id)}>
                    <Copy size={13} strokeWidth={1.8} aria-hidden="true" />
                    <span>复制</span>
                </button>
                <button type="button" className="cs-node-toolbar-danger" title="删除卡片" aria-label={`删除卡片：${node.title}`} onClick={() => data.onDelete(node.id)}>
                    <Trash2 size={13} strokeWidth={1.8} aria-hidden="true" />
                    <span>删除</span>
                </button>
            </NodeToolbar>

            <div className="cs-node-title" title={node.title}>
                <KindIcon size={13} strokeWidth={1.8} aria-hidden="true" />
                <span className="cs-node-title-text">{node.title}</span>
                {node.tag ? <span className="cs-node-tag">{node.tag}</span> : null}
            </div>

            <Handle type="target" position={Position.Left} className="cs-handle cs-handle-target" />

            {node.kind === "text" ? (
                <div className="cs-card cs-card-text">
                    <div className="cs-text-head">
                        <span className="cs-kind-chip">
                            <Type size={11} strokeWidth={1.9} aria-hidden="true" />
                            文本卡片
                        </span>
                        <span className="cs-status-dot" data-status="done">
                            可编辑
                        </span>
                    </div>
                    <textarea
                        className="cs-text-area nodrag nowheel cs-scroll"
                        value={node.text ?? ""}
                        placeholder="写下描述、脚本或提示词…"
                        aria-label={`编辑文本卡片：${node.title}`}
                        spellCheck={false}
                        onChange={(event) => data.onTextChange(node.id, event.target.value)}
                        onMouseDown={(event) => event.stopPropagation()}
                        onDoubleClick={(event) => event.stopPropagation()}
                    />
                    <div className="cs-text-foot">
                        <span>{textLength} 字</span>
                        <span>可直接输入编辑</span>
                    </div>
                </div>
            ) : (
                <div className="cs-card cs-card-media" data-status={node.status}>
                    <Thumb preset={node.thumb} mediaUrl={node.mediaUrl} kind={node.kind} className="cs-node-thumb" />
                    <div className="cs-node-toprow">
                        <span className="cs-status-chip" data-status={node.status}>
                            {node.status === "generating" ? <Loader2 size={11} className="cs-spin" aria-hidden="true" /> : null}
                            {node.status === "failed" ? <CircleAlert size={11} aria-hidden="true" /> : null}
                            {STATUS_LABEL[node.status]}
                        </span>
                        {node.duration && node.kind === "video" ? <span className="cs-duration-chip">{node.duration}s</span> : null}
                    </div>

                    {node.status === "generating" ? (
                        <div className="cs-generating" aria-live="polite">
                            <div className="cs-stream-bar cs-generating-bar" aria-hidden="true" />
                            <span>正在模拟生成…</span>
                        </div>
                    ) : null}

                    {node.status === "idle" && !node.mediaUrl ? (
                        <div className="cs-node-placeholder">
                            <span className="cs-node-placeholder-icon" aria-hidden="true">
                                {node.kind === "video" ? <PlaySquare size={22} strokeWidth={1.5} /> : node.kind === "audio" ? <Music2 size={22} strokeWidth={1.5} /> : <ImageIcon size={22} strokeWidth={1.5} />}
                            </span>
                            <span className="cs-node-placeholder-text">{node.kind === "video" ? "视频占位 · 用底部提示词条生成" : "图片占位 · 用底部提示词条生成"}</span>
                            {node.mediaName ? <span className="cs-node-filename">{truncateText(node.mediaName, 26)}</span> : null}
                        </div>
                    ) : null}

                    {node.status === "failed" ? (
                        <div className="cs-node-placeholder">
                            <span className="cs-node-placeholder-icon" aria-hidden="true">
                                <CircleAlert size={22} strokeWidth={1.5} />
                            </span>
                            <span className="cs-node-placeholder-text">模拟生成失败，可重新生成</span>
                        </div>
                    ) : null}

                    {node.mediaName && node.mediaUrl ? <span className="cs-node-filename cs-node-filename-done">{truncateText(node.mediaName, 24)}</span> : null}

                    <div className="cs-node-scrim">
                        {node.prompt ? <p className="cs-node-prompt">{truncateText(node.prompt, 64)}</p> : null}
                        <div className="cs-node-scrim-row">
                            <span className="cs-node-model">{node.model ? findModelName(mediaKind, node.model) : mediaKind === "video" ? "视频卡片" : "图片卡片"}</span>
                            {node.ratioId ? <span className="cs-node-ratio">{node.ratioId}</span> : null}
                        </div>
                    </div>
                </div>
            )}

            <Handle type="source" position={Position.Right} className="cs-handle cs-handle-source" />
        </div>
    );
});

export const studioNodeTypes = { studio: StudioNodeCard };
