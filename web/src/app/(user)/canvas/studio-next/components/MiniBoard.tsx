"use client";

/*
 * Canvas Studio Next — prototype rebuilt for infinite-canvas, 2026-12-16.
 * Derived from videvo-canvas-source Canvas Studio (Copyright (C) 2023-2026 QuantumNous,
 * AGPL-3.0-or-later; see project NOTICE).
 */
import { useId } from "react";

import { buildMiniBoard, miniBoardPath } from "../mini-board";
import { THUMB_PRESETS } from "../presets";
import type { StudioEdge, StudioNode } from "../types";

type MiniBoardProps = {
    nodes: StudioNode[];
    edges: StudioEdge[];
    className?: string;
    title?: string;
};

/** Cover preview that draws a miniature version of the actual canvas graph. */
export function MiniBoard({ nodes, edges, className, title }: MiniBoardProps) {
    const rawId = useId();
    const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, "");
    const layout = buildMiniBoard(nodes, edges);
    if (layout.empty) {
        return (
            <div className={`cs-miniboard-empty ${className ?? ""}`} aria-label={title ? `${title}（空画布）` : "空画布"} role="img">
                <svg viewBox="0 0 320 200" className="cs-miniboard-svg" aria-hidden="true">
                    <path d="M 118 100 C 132 100, 142 94, 158 94" fill="none" stroke="rgb(255 255 255 / 26%)" strokeWidth="1.1" strokeDasharray="3 3" />
                    <rect x="58" y="76" width="60" height="48" rx="9" fill="rgb(255 255 255 / 5%)" stroke="rgb(255 255 255 / 16%)" strokeWidth="0.9" />
                    <rect x="70" y="90" width="28" height="2.6" rx="1.3" fill="rgb(255 255 255 / 38%)" />
                    <rect x="70" y="97" width="36" height="2.2" rx="1.1" fill="rgb(255 255 255 / 20%)" />
                    <rect x="70" y="104" width="22" height="2.2" rx="1.1" fill="rgb(255 255 255 / 16%)" />
                    <rect x="158" y="68" width="70" height="52" rx="9" fill="rgb(255 255 255 / 3%)" stroke="rgb(255 255 255 / 20%)" strokeWidth="0.9" strokeDasharray="3.5 3" />
                    <circle cx="193" cy="94" r="9" fill="rgb(255 255 255 / 7%)" />
                    <path d="M 189 94 H 197 M 193 90 V 98" stroke="rgb(255 255 255 / 55%)" strokeWidth="1.2" strokeLinecap="round" />
                    <rect x="242" y="82" width="36" height="2.4" rx="1.2" fill="rgb(255 255 255 / 14%)" />
                    <rect x="242" y="90" width="22" height="2.2" rx="1.1" fill="rgb(255 255 255 / 9%)" />
                </svg>
            </div>
        );
    }
    const usedPresets = Array.from(new Set(layout.nodes.filter((node) => node.kind !== "text").map((node) => node.thumb)));
    return (
        <svg
            viewBox={`0 0 ${layout.viewWidth} ${layout.viewHeight}`}
            preserveAspectRatio="xMidYMid meet"
            className={`cs-miniboard-svg ${className ?? ""}`}
            role="img"
            aria-label={title ? `${title} 画布缩略预览` : "画布缩略预览"}
        >
            <defs>
                {usedPresets.map((preset) => {
                    const swatch = THUMB_PRESETS[preset].swatch;
                    return (
                        <linearGradient key={preset} id={`${uid}-${preset}`} x1="0" y1="0" x2="1" y2="1">
                            <stop offset="0%" stopColor={swatch[0]} />
                            <stop offset="100%" stopColor={swatch[1]} />
                        </linearGradient>
                    );
                })}
            </defs>
            {layout.edges.map((edge) => (
                <path key={edge.id} d={miniBoardPath(edge)} fill="none" stroke="rgb(255 255 255 / 30%)" strokeWidth="1.05" strokeLinecap="round" />
            ))}
            {layout.nodes.map((node) => {
                if (node.kind === "text") {
                    const lineHeight = Math.min(4.4, Math.max(2.4, node.height * 0.075));
                    const lines = Math.max(2, Math.min(5, Math.floor(node.height / (lineHeight * 2.4))));
                    return (
                        <g key={node.id}>
                            <rect x={node.x} y={node.y} width={node.width} height={node.height} rx={Math.min(8, node.width * 0.11)} fill="#262626" stroke="rgb(255 255 255 / 16%)" strokeWidth="0.9" />
                            <rect x={node.x + node.width * 0.1} y={node.y + node.height * 0.12} width={node.width * 0.5} height={lineHeight} rx={lineHeight / 2} fill="rgb(255 255 255 / 62%)" />
                            {Array.from({ length: lines }).map((_, index) => (
                                <rect
                                    key={index}
                                    x={node.x + node.width * 0.1}
                                    y={node.y + node.height * 0.12 + lineHeight * 2.4 + index * lineHeight * 2}
                                    width={node.width * (index % 2 === 0 ? 0.74 : 0.56)}
                                    height={lineHeight * 0.72}
                                    rx={lineHeight * 0.36}
                                    fill="rgb(255 255 255 / 22%)"
                                />
                            ))}
                        </g>
                    );
                }
                return (
                    <g key={node.id}>
                        <rect
                            x={node.x}
                            y={node.y}
                            width={node.width}
                            height={node.height}
                            rx={Math.min(9, node.width * 0.1)}
                            fill={`url(#${uid}-${node.thumb})`}
                            stroke="rgb(255 255 255 / 20%)"
                            strokeWidth="0.9"
                        />
                        {node.kind === "video" ? (
                            <g opacity="0.92">
                                <circle cx={node.x + node.width / 2} cy={node.y + node.height / 2} r={Math.min(11, node.width * 0.12)} fill="rgb(0 0 0 / 38%)" stroke="rgb(255 255 255 / 55%)" strokeWidth="0.8" />
                                <path
                                    d={`M ${node.x + node.width / 2 - 2.6} ${node.y + node.height / 2 - 3.8} L ${node.x + node.width / 2 + 4.2} ${node.y + node.height / 2} L ${node.x + node.width / 2 - 2.6} ${node.y + node.height / 2 + 3.8} Z`}
                                    fill="rgb(255 255 255 / 92%)"
                                />
                            </g>
                        ) : null}
                        {node.generating ? (
                            <rect x={node.x} y={node.y} width={node.width} height={node.height} rx={Math.min(9, node.width * 0.1)} fill="rgb(11 11 11 / 45%)" />
                        ) : null}
                    </g>
                );
            })}
        </svg>
    );
}
