"use client";

/*
 * Canvas Studio Next — prototype rebuilt for infinite-canvas, 2026-12-16.
 * Derived from videvo-canvas-source Canvas Studio (Copyright (C) 2023-2026 QuantumNous,
 * AGPL-3.0-or-later; see project NOTICE).
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Film, Image as ImageIcon, Loader2, Sparkles, Type, X } from "lucide-react";

import { COUNT_OPTIONS, DURATION_OPTIONS, IMAGE_MODELS, RATIO_OPTIONS, VIDEO_MODELS, findModelName } from "../presets";
import type { StudioNode } from "../types";
import { Thumb } from "./Thumb";

export type PromptGenerateOptions = {
    prompt: string;
    kind: "image" | "video";
    modelId: string;
    ratioId: string;
    count: number;
    duration?: number;
};

type PromptBarProps = {
    selectedNodes: StudioNode[];
    busy: boolean;
    onGenerate: (options: PromptGenerateOptions) => void;
    onClearSelection: () => void;
    onFocusNode?: (id: string) => void;
};

export function PromptBar({ selectedNodes, busy, onGenerate, onClearSelection }: PromptBarProps) {
    const primary = selectedNodes[0];
    const primaryId = primary?.id ?? "";
    const [prompt, setPrompt] = useState("");
    const [kind, setKind] = useState<"image" | "video">("image");
    const [modelId, setModelId] = useState(IMAGE_MODELS[0].id);
    const [ratioId, setRatioId] = useState("16:9");
    const [count, setCount] = useState(1);
    const [duration, setDuration] = useState(8);
    const [menu, setMenu] = useState<"model" | "params" | null>(null);
    const inputRef = useRef<HTMLTextAreaElement>(null);

    const models = kind === "video" ? VIDEO_MODELS : IMAGE_MODELS;

    // Prefill from the primary selected card whenever the selection target changes.
    useEffect(() => {
        if (!primary) return;
        const nextKind: "image" | "video" = primary.kind === "video" ? "video" : "image";
        setKind(nextKind);
        setModelId(nextKind === "video" ? VIDEO_MODELS[0].id : IMAGE_MODELS[0].id);
        setRatioId(primary.ratioId || (nextKind === "video" ? "16:9" : "1:1"));
        setDuration(primary.duration || 8);
        setCount(1);
        setMenu(null);
        const raw = primary.kind === "text" ? (primary.text ?? primary.prompt ?? "") : (primary.prompt ?? "");
        // Keep the bar compact: collapse newlines and clamp very long briefs; the text card keeps the full copy.
        const singleLine = raw.replace(/\s+/g, " ").trim();
        setPrompt(singleLine.length > 82 ? `${singleLine.slice(0, 82)}…` : singleLine);
    }, [primaryId]);

    // Grow with the prompt (capped) so multi-line prefills are never clipped by the footer row.
    useLayoutEffect(() => {
        const el = inputRef.current;
        if (!el) return;
        el.style.height = "auto";
        el.style.height = `${Math.min(112, Math.max(48, el.scrollHeight))}px`;
    }, [prompt, primaryId]);

    const placeholder = useMemo(() => {
        if (!primary) return "";
        if (kind === "video") {
            return primary.kind === "text" ? "描述镜头如何运动、场景如何转场…" : "描述你想生成的视频镜头，如运镜、光线与节奏…";
        }
        return primary.kind === "text" ? "基于这段文案，描述你想生成的画面…" : "描述你想生成的图片，如主体、构图、色调与材质…";
    }, [kind, primary]);

    if (!primary) {
        return (
            <div className="cs-prompt-hint" role="note">
                <Sparkles size={13} className="cs-ai-ink" aria-hidden="true" />
                <span>选中卡片后，可在这里输入提示词并模拟生成</span>
                <kbd>双击画布</kbd>
                <span>添加卡片</span>
            </div>
        );
    }

    const switchKind = (next: "image" | "video") => {
        if (next === kind) return;
        setKind(next);
        setModelId(next === "video" ? VIDEO_MODELS[0].id : IMAGE_MODELS[0].id);
        setRatioId(next === "video" ? "16:9" : "1:1");
        setMenu(null);
    };

    const submit = () => {
        const text = prompt.trim();
        if (!text || busy) return;
        onGenerate({
            prompt: text,
            kind,
            modelId,
            ratioId,
            count,
            duration: kind === "video" ? duration : undefined,
        });
        setMenu(null);
    };

    return (
        <div className="cs-promptbar" role="dialog" aria-label="选择提示词条" data-kind={kind}>
            {menu ? <button type="button" className="cs-pb-catcher" aria-label="关闭弹出菜单" onClick={() => setMenu(null)} /> : null}

            <div className="cs-promptbar-refs">
                <span className="cs-ref-label">
                    {selectedNodes.length > 1 ? `已选 ${selectedNodes.length} 张` : "参考卡片"}
                </span>
                <div className="cs-ref-strip cs-scroll">
                    {selectedNodes.slice(0, 4).map((node) =>
                        node.kind === "text" ? (
                            <span key={node.id} className="cs-ref-card cs-ref-card-text" title={node.title}>
                                <span className="cs-ref-text-icon" aria-hidden="true">
                                    <Type size={12} strokeWidth={1.9} />
                                </span>
                                <span className="cs-ref-card-name">{node.title}</span>
                            </span>
                        ) : (
                            <span key={node.id} className="cs-ref-card" title={node.title}>
                                <Thumb preset={node.thumb} mediaUrl={node.mediaUrl} kind={node.kind} showPlay={false} className="cs-ref-thumb" />
                                <span className="cs-ref-card-name">{node.title}</span>
                            </span>
                        ),
                    )}
                    {selectedNodes.length > 4 ? <span className="cs-ref-more">+{selectedNodes.length - 4}</span> : null}
                </div>
                <button type="button" className="cs-promptbar-close" aria-label="取消选择" title="取消选择 (Esc)" onClick={onClearSelection}>
                    <X size={14} strokeWidth={1.9} aria-hidden="true" />
                </button>
            </div>

            <textarea
                ref={inputRef}
                className="cs-promptbar-input cs-scroll"
                rows={1}
                value={prompt}
                aria-label="提示词"
                placeholder={placeholder}
                spellCheck={false}
                onChange={(event) => setPrompt(event.target.value)}
                onKeyDown={(event) => {
                    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                        event.preventDefault();
                        submit();
                    }
                }}
            />

            <div className="cs-promptbar-controls">
                <div className="cs-pb-left">
                    <div className="cs-pb-menu-wrap">
                        <button
                            type="button"
                            className="cs-pb-pill cs-pb-kind"
                            aria-haspopup="menu"
                            aria-expanded={menu === "params"}
                            title="切换生成类型、画幅与数量"
                            onClick={() => setMenu(menu === "params" ? null : "params")}
                        >
                            {kind === "video" ? <Film size={13} strokeWidth={1.8} aria-hidden="true" /> : <ImageIcon size={13} strokeWidth={1.8} aria-hidden="true" />}
                            <span>{kind === "video" ? "视频" : "图片"}</span>
                            <span className="cs-pb-dot" aria-hidden="true" />
                            <span className="cs-pb-muted">{ratioId}</span>
                            {kind === "video" ? <span className="cs-pb-muted">{duration}s</span> : null}
                            {count > 1 ? <span className="cs-pb-muted">×{count}</span> : null}
                            <ChevronDown size={12} strokeWidth={1.8} aria-hidden="true" />
                        </button>
                        {menu === "params" ? (
                            <div className="cs-pb-menu cs-pb-params" role="menu" aria-label="生成参数">
                                <div className="cs-pb-menu-label">类型</div>
                                <div className="cs-pb-chips">
                                    <button type="button" className="cs-pb-chip" data-active={kind === "image"} onClick={() => switchKind("image")}>
                                        <ImageIcon size={12} aria-hidden="true" /> 图片
                                    </button>
                                    <button type="button" className="cs-pb-chip" data-active={kind === "video"} onClick={() => switchKind("video")}>
                                        <Film size={12} aria-hidden="true" /> 视频
                                    </button>
                                </div>
                                <div className="cs-pb-menu-label">画幅</div>
                                <div className="cs-pb-chips">
                                    {RATIO_OPTIONS.map((option) => (
                                        <button key={option.id} type="button" className="cs-pb-chip" data-active={ratioId === option.id} onClick={() => setRatioId(option.id)}>
                                            {option.label}
                                        </button>
                                    ))}
                                </div>
                                {kind === "video" ? (
                                    <>
                                        <div className="cs-pb-menu-label">时长</div>
                                        <div className="cs-pb-chips">
                                            {DURATION_OPTIONS.map((option) => (
                                                <button key={option} type="button" className="cs-pb-chip" data-active={duration === option} onClick={() => setDuration(option)}>
                                                    {option}s
                                                </button>
                                            ))}
                                        </div>
                                    </>
                                ) : null}
                                <div className="cs-pb-menu-label">数量</div>
                                <div className="cs-pb-chips">
                                    {COUNT_OPTIONS.map((option) => (
                                        <button key={option} type="button" className="cs-pb-chip" data-active={count === option} onClick={() => setCount(option)}>
                                            ×{option}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        ) : null}
                    </div>

                    <div className="cs-pb-menu-wrap">
                        <button
                            type="button"
                            className="cs-pb-pill cs-pb-model"
                            aria-haspopup="menu"
                            aria-expanded={menu === "model"}
                            title="切换原型模型"
                            onClick={() => setMenu(menu === "model" ? null : "model")}
                        >
                            <Sparkles size={13} className="cs-ai-ink" aria-hidden="true" />
                            <span className="cs-pb-model-name">{findModelName(kind, modelId)}</span>
                            <ChevronDown size={12} strokeWidth={1.8} aria-hidden="true" />
                        </button>
                        {menu === "model" ? (
                            <div className="cs-pb-menu cs-pb-models" role="menu" aria-label="模型选择">
                                <div className="cs-pb-menu-label">{kind === "video" ? "视频模型 · 原型" : "图片模型 · 原型"}</div>
                                {models.map((model) => (
                                    <button
                                        key={model.id}
                                        type="button"
                                        role="menuitemradio"
                                        aria-checked={modelId === model.id}
                                        className="cs-pb-model-item"
                                        data-active={modelId === model.id}
                                        onClick={() => {
                                            setModelId(model.id);
                                            setMenu(null);
                                        }}
                                    >
                                        <span className="cs-pb-model-item-text">
                                            <strong>{model.name}</strong>
                                            <small>{model.note}</small>
                                        </span>
                                        {modelId === model.id ? <Check size={14} strokeWidth={2} aria-hidden="true" /> : null}
                                    </button>
                                ))}
                            </div>
                        ) : null}
                    </div>
                </div>

                <div className="cs-pb-right">
                    <span className="cs-pb-note" title="原型演示只创建节点，不会发起真实付费请求">
                        原型 · 不扣费
                    </span>
                    <button
                        type="button"
                        className="cs-pb-generate"
                        disabled={!prompt.trim() || busy}
                        aria-label="开始模拟生成"
                        title="模拟生成（⌘/Ctrl + Enter）"
                        onClick={submit}
                    >
                        {busy ? <Loader2 size={15} className="cs-spin" aria-hidden="true" /> : <Sparkles size={15} strokeWidth={1.9} aria-hidden="true" />}
                        <span>{busy ? "生成中…" : kind === "video" ? "生成视频" : "生成图片"}</span>
                    </button>
                </div>
            </div>
        </div>
    );
}
