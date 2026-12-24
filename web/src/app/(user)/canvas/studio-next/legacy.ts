/*
 * Canvas Studio Next — prototype rebuilt for infinite-canvas, 2026-12-16.
 * Interaction and visual language reference: videvo-canvas-source Canvas Studio
 * (Copyright (C) 2023-2026 QuantumNous, AGPL-3.0-or-later; see project NOTICE and
 * https://github.com/QuantumNous/new-api). Original implementation adapted here;
 * no backend or paid model calls are made by this prototype.
 */
import { pickThumbPreset } from "./presets";
import { createStudioId, initialChatMessage } from "./templates";
import type { StudioBackgroundMode, StudioEdge, StudioEdgeRole, StudioNode, StudioNodeKind, StudioNodeStatus, StudioProject, StudioThumbPreset } from "./types";
import { THUMB_PRESETS } from "./presets";

/** Loose shapes so both old CanvasProject records and exported JSON can be adapted. */
export type LegacyNodeLike = {
    id?: string;
    type?: string;
    title?: string;
    position?: { x?: number; y?: number };
    width?: number;
    height?: number;
    data?: { title?: string; text?: string; kind?: string; status?: string; prompt?: string; thumb?: string };
    metadata?: Record<string, unknown>;
};

export type LegacyProjectLike = {
    id?: string;
    title?: string;
    createdAt?: string;
    updatedAt?: string;
    nodes?: LegacyNodeLike[];
    connections?: Array<{ id?: string; fromNodeId?: string; toNodeId?: string; role?: string }>;
    backgroundMode?: string;
    chat?: unknown;
};

const FALLBACK_SIZE: Record<StudioNodeKind, { width: number; height: number }> = {
    text: { width: 300, height: 210 },
    image: { width: 280, height: 300 },
    video: { width: 340, height: 220 },
    audio: { width: 300, height: 140 },
};

const EDGE_ROLES: StudioEdgeRole[] = ["reference", "prompt", "first_frame", "last_frame", "continuation"];

function finite(value: unknown, fallback: number): number {
    return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, Math.round(value)));
}

function mapLegacyKind(type: string | undefined): StudioNodeKind | null {
    switch ((type || "").toLowerCase()) {
        case "text":
            return "text";
        case "image":
        case "panorama":
        case "director":
            return "image";
        case "video":
            return "video";
        case "audio":
            return "audio";
        default:
            // Group frames and config anchors are not represented in the prototype graph.
            return null;
    }
}

function mapLegacyStatus(status: unknown, hasMedia: boolean): StudioNodeStatus {
    if (status === "loading" || status === "stopping") return "generating";
    if (status === "error" || status === "stopped") return "failed";
    if (hasMedia) return "done";
    return "idle";
}

function readMediaUrl(metadata: Record<string, unknown> | undefined, kind: StudioNodeKind): string | undefined {
    if (!metadata || kind === "text") return undefined;
    const candidates: unknown[] = [metadata.content];
    const videvo = metadata.videvo as Record<string, unknown> | undefined;
    if (videvo && typeof videvo === "object") {
        const media = videvo.media as Record<string, unknown> | undefined;
        candidates.push(media?.url, videvo.url);
    }
    for (const candidate of candidates) {
        if (typeof candidate !== "string" || !candidate) continue;
        if (/^(data:image\/|https?:\/\/|blob:|\/)/i.test(candidate)) return candidate;
    }
    return undefined;
}

function legacyThumb(value: unknown, seed: string): StudioThumbPreset {
    if (typeof value === "string" && value in THUMB_PRESETS) return value as StudioThumbPreset;
    return pickThumbPreset(seed);
}

/**
 * Adapts a legacy infinite-canvas CanvasProject (or an old JSON export) into the
 * studio-next prototype model. Pure and side-effect free so it can be unit tested.
 */
export function adaptLegacyProject(raw: LegacyProjectLike, fallbackId?: string): StudioProject | null {
    if (!raw || typeof raw !== "object") return null;
    const sourceNodes = Array.isArray(raw.nodes) ? raw.nodes : [];
    const nodes: StudioNode[] = [];
    const idMap = new Map<string, string>();

    sourceNodes.forEach((source, index) => {
        if (!source || typeof source !== "object") return;
        const kind = mapLegacyKind(source.type ?? source.data?.kind);
        if (!kind) return;
        const oldId = typeof source.id === "string" && source.id ? source.id : `legacy_${index}`;
        const id = createStudioId(kind);
        idMap.set(oldId, id);
        const metadata = source.metadata && typeof source.metadata === "object" ? source.metadata : undefined;
        const size = FALLBACK_SIZE[kind];
        const width = clamp(finite(source.width, size.width), 160, 640);
        const height = clamp(finite(source.height, size.height), 100, 640);
        const title = (source.title || source.data?.title || "").trim() || `${kind === "text" ? "文本" : kind === "image" ? "图片" : kind === "video" ? "视频" : "音频"}卡片`;
        const text = kind === "text" ? String(metadata?.content ?? source.data?.text ?? "").slice(0, 20000) : undefined;
        const mediaUrl = readMediaUrl(metadata, kind);
        const status = mapLegacyStatus(metadata?.status ?? source.data?.status, Boolean(mediaUrl) || Boolean(text));
        nodes.push({
            id,
            kind,
            title,
            x: finite(source.position?.x, 0),
            y: finite(source.position?.y, 0),
            width,
            height,
            status,
            text: text || undefined,
            prompt: typeof metadata?.prompt === "string" ? metadata.prompt.slice(0, 2000) : source.data?.prompt,
            thumb: legacyThumb(source.data?.thumb, title + id),
            mediaUrl,
            generated: status === "done" && Boolean(mediaUrl),
        });
    });

    const edges: StudioEdge[] = [];
    const seen = new Set<string>();
    (Array.isArray(raw.connections) ? raw.connections : []).forEach((connection) => {
        if (!connection) return;
        const source = connection.fromNodeId ? idMap.get(connection.fromNodeId) : undefined;
        const target = connection.toNodeId ? idMap.get(connection.toNodeId) : undefined;
        if (!source || !target || source === target) return;
        const key = `${source}->${target}`;
        if (seen.has(key)) return;
        seen.add(key);
        const role = EDGE_ROLES.includes(connection.role as StudioEdgeRole) ? (connection.role as StudioEdgeRole) : "reference";
        edges.push({ id: createStudioId("edge"), source, target, role });
    });

    const now = new Date().toISOString();
    const backgroundMode: StudioBackgroundMode = raw.backgroundMode === "dots" || raw.backgroundMode === "lines" || raw.backgroundMode === "blank" ? raw.backgroundMode : "dots";
    return {
        id: typeof raw.id === "string" && raw.id ? raw.id : fallbackId || createStudioId("project"),
        title: (raw.title || "").trim() || "未命名画布",
        createdAt: typeof raw.createdAt === "string" && raw.createdAt ? raw.createdAt : now,
        updatedAt: typeof raw.updatedAt === "string" && raw.updatedAt ? raw.updatedAt : now,
        nodes,
        edges,
        templateId: "legacy",
        origin: "legacy",
        backgroundMode,
        showEdges: true,
        minimapOpen: true,
        selectedIds: nodes[0] && nodes[0].kind === "text" ? [nodes[0].id] : [],
        chat: initialChatMessage(),
    };
}
