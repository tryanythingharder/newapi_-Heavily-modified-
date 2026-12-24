/*
 * Canvas Studio Next — prototype rebuilt for infinite-canvas, 2026-12-16.
 * Derived from videvo-canvas-source Canvas Studio (Copyright (C) 2023-2026 QuantumNous,
 * AGPL-3.0-or-later; see project NOTICE). Original implementation; no paid API calls.
 */
import { THUMB_PRESETS } from "./presets";
import type { StudioEdge, StudioNode, StudioNodeKind, StudioThumbPreset } from "./types";

export const MINI_BOARD_WIDTH = 320;
export const MINI_BOARD_HEIGHT = 200;

export type MiniBoardNode = {
    id: string;
    x: number;
    y: number;
    width: number;
    height: number;
    kind: StudioNodeKind;
    thumb: StudioThumbPreset;
    title: string;
    generating: boolean;
};

export type MiniBoardEdge = {
    id: string;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
};

export type MiniBoardLayout = {
    empty: boolean;
    nodes: MiniBoardNode[];
    edges: MiniBoardEdge[];
    viewWidth: number;
    viewHeight: number;
};

type MiniBoardOptions = {
    width?: number;
    height?: number;
    padding?: number;
};

/**
 * Projects a canvas graph into a cover-sized SVG coordinate space.
 * Used by Hub project cards and template previews (adapted from the reference
 * CanvasProjectCard MiniBoardMap idea). Pure and unit-testable.
 */
export function buildMiniBoard(
    sourceNodes: StudioNode[],
    sourceEdges: StudioEdge[],
    options: MiniBoardOptions = {},
): MiniBoardLayout {
    const viewWidth = options.width ?? MINI_BOARD_WIDTH;
    const viewHeight = options.height ?? MINI_BOARD_HEIGHT;
    const padding = options.padding ?? 20;
    const nodes = (Array.isArray(sourceNodes) ? sourceNodes : []).filter(
        (node) => node && Number.isFinite(node.x) && Number.isFinite(node.y) && node.width > 0 && node.height > 0,
    );
    if (!nodes.length) {
        return { empty: true, nodes: [], edges: [], viewWidth, viewHeight };
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const node of nodes) {
        minX = Math.min(minX, node.x);
        minY = Math.min(minY, node.y);
        maxX = Math.max(maxX, node.x + node.width);
        maxY = Math.max(maxY, node.y + node.height);
    }
    const contentW = Math.max(1, maxX - minX);
    const contentH = Math.max(1, maxY - minY);
    const scale = Math.min((viewWidth - padding * 2) / contentW, (viewHeight - padding * 2) / contentH);
    const boardW = contentW * scale;
    const boardH = contentH * scale;
    const offsetX = padding + (viewWidth - padding * 2 - boardW) / 2;
    const offsetY = padding + (viewHeight - padding * 2 - boardH) / 2;
    const toBoardX = (x: number) => offsetX + (x - minX) * scale;
    const toBoardY = (y: number) => offsetY + (y - minY) * scale;

    const mapped: MiniBoardNode[] = nodes.map((node) => ({
        id: node.id,
        x: toBoardX(node.x),
        y: toBoardY(node.y),
        width: Math.max(4, node.width * scale),
        height: Math.max(4, node.height * scale),
        kind: node.kind,
        thumb: node.thumb && node.thumb in THUMB_PRESETS ? node.thumb : "mono",
        title: node.title,
        generating: node.status === "generating",
    }));
    const byId = new Map(mapped.map((node) => [node.id, node]));
    const edges: MiniBoardEdge[] = [];
    const seen = new Set<string>();
    for (const edge of Array.isArray(sourceEdges) ? sourceEdges : []) {
        if (!edge || seen.has(edge.id)) continue;
        const from = byId.get(edge.source);
        const to = byId.get(edge.target);
        if (!from || !to || from.id === to.id) continue;
        seen.add(edge.id);
        edges.push({
            id: edge.id,
            x1: from.x + from.width,
            y1: from.y + from.height / 2,
            x2: to.x,
            y2: to.y + to.height / 2,
        });
    }
    return { empty: false, nodes: mapped, edges, viewWidth, viewHeight };
}

export function miniBoardPath(edge: MiniBoardEdge): string {
    const span = Math.max(8, Math.abs(edge.x2 - edge.x1) * 0.45);
    return `M ${edge.x1.toFixed(2)} ${edge.y1.toFixed(2)} C ${(edge.x1 + span).toFixed(2)} ${edge.y1.toFixed(2)}, ${(edge.x2 - span).toFixed(2)} ${edge.y2.toFixed(2)}, ${edge.x2.toFixed(2)} ${edge.y2.toFixed(2)}`;
}
