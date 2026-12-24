/*
 * Canvas Studio Next — prototype rebuilt for infinite-canvas, 2026-12-16.
 * Derived from videvo-canvas-source Canvas Studio (Copyright (C) 2023-2026 QuantumNous,
 * AGPL-3.0-or-later; see project NOTICE). Original implementation; no paid API calls.
 */
import { adaptLegacyProject, type LegacyProjectLike } from "./legacy";
import { pickThumbPreset, THUMB_PRESETS } from "./presets";
import { createStudioId, initialChatMessage } from "./templates";
import type {
    StudioBackgroundMode,
    StudioChatMessage,
    StudioEdge,
    StudioEdgeRole,
    StudioNode,
    StudioNodeKind,
    StudioNodeStatus,
    StudioProject,
    StudioProjectTemplate,
    StudioThumbPreset,
} from "./types";

const KINDS: StudioNodeKind[] = ["text", "image", "video", "audio"];
const STATUSES: StudioNodeStatus[] = ["idle", "generating", "done", "failed"];
const EDGE_ROLES: StudioEdgeRole[] = ["reference", "prompt", "first_frame", "last_frame", "continuation"];
const BACKGROUND_MODES: StudioBackgroundMode[] = ["dots", "lines", "blank"];
const TEMPLATES: StudioProjectTemplate[] = ["brand-board", "product-storyboard", "narrative-ad", "composer", "blank", "legacy", "imported"];
const MAX_NODES = 200;
const MAX_EDGES = 600;

export function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function finite(value: unknown, fallback: number): number {
    return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}

function text(value: unknown, max: number, fallback = ""): string {
    return typeof value === "string" ? value.slice(0, max) : fallback;
}

function isoOr(value: unknown, fallback: string): string {
    if (typeof value === "string" && Number.isFinite(new Date(value).getTime())) return value;
    return fallback;
}

function safeMediaUrl(value: unknown): string | undefined {
    if (typeof value !== "string" || !value) return undefined;
    if (/^data:image\//i.test(value)) return value;
    if (/^https?:\/\//i.test(value) || /^blob:/i.test(value) || (value.startsWith("/") && !value.startsWith("//"))) return value;
    return undefined;
}

function normalizeChat(value: unknown): StudioChatMessage[] {
    if (!Array.isArray(value)) return initialChatMessage();
    const messages: StudioChatMessage[] = [];
    for (const item of value.slice(-80)) {
        if (!isRecord(item)) continue;
        const role = item.role === "user" ? "user" : "assistant";
        const body = text(item.text, 6000).trim();
        if (!body) continue;
        messages.push({
            id: text(item.id, 80) || createStudioId("msg"),
            role,
            text: body,
            createdAt: isoOr(item.createdAt, new Date().toISOString()),
        });
    }
    return messages.length ? messages : initialChatMessage();
}

/** Validates unknown JSON into a StudioProject, clamped so persisted/imported data stays safe. */
export function normalizeStudioProject(raw: unknown, options: { now?: number } = {}): StudioProject | null {
    if (!isRecord(raw) || !Array.isArray(raw.nodes)) return null;
    const stamp = new Date(options.now ?? Date.now()).toISOString();
    const usedIds = new Set<string>();
    const nodes: StudioNode[] = [];
    for (const item of raw.nodes.slice(0, MAX_NODES)) {
        if (!isRecord(item)) continue;
        const kind = KINDS.includes(item.kind as StudioNodeKind) ? (item.kind as StudioNodeKind) : null;
        if (!kind) continue;
        let id = text(item.id, 80) || createStudioId(kind);
        if (usedIds.has(id)) id = createStudioId(kind);
        usedIds.add(id);
        const node: StudioNode = {
            id,
            kind,
            title: text(item.title, 120).trim() || (kind === "text" ? "文本卡片" : kind === "image" ? "图片卡片" : kind === "video" ? "视频卡片" : "音频卡片"),
            x: clamp(finite(item.x, 0), -100000, 100000),
            y: clamp(finite(item.y, 0), -100000, 100000),
            width: Math.round(clamp(finite(item.width, kind === "text" ? 300 : kind === "image" ? 280 : 340), 160, 720)),
            height: Math.round(clamp(finite(item.height, kind === "text" ? 210 : kind === "image" ? 300 : 220), 100, 720)),
            status: STATUSES.includes(item.status as StudioNodeStatus) ? (item.status as StudioNodeStatus) : kind === "text" ? "done" : "idle",
        };
        if (kind !== "text") {
            node.thumb = typeof item.thumb === "string" && item.thumb in THUMB_PRESETS ? (item.thumb as StudioThumbPreset) : pickThumbPreset(node.title + id);
        }
        const body = text(item.text, 20000);
        if (body) node.text = body;
        const prompt = text(item.prompt, 4000);
        if (prompt) node.prompt = prompt;
        const mediaUrl = safeMediaUrl(item.mediaUrl);
        if (mediaUrl) node.mediaUrl = mediaUrl;
        const mediaName = text(item.mediaName, 200);
        if (mediaName) node.mediaName = mediaName;
        const model = text(item.model, 80);
        if (model) node.model = model;
        const ratioId = text(item.ratioId, 12);
        if (ratioId) node.ratioId = ratioId;
        if (typeof item.duration === "number" && Number.isFinite(item.duration)) node.duration = clamp(Math.round(item.duration), 1, 60);
        const tag = text(item.tag, 24);
        if (tag) node.tag = tag;
        if (item.generated === true) node.generated = true;
        nodes.push(node);
    }
    const nodeIds = new Set(nodes.map((node) => node.id));
    const edges: StudioEdge[] = [];
    const edgeKeys = new Set<string>();
    for (const item of (Array.isArray(raw.edges) ? raw.edges : []).slice(0, MAX_EDGES)) {
        if (!isRecord(item)) continue;
        const source = text(item.source, 80);
        const target = text(item.target, 80);
        if (!nodeIds.has(source) || !nodeIds.has(target) || source === target) continue;
        const key = `${source}->${target}`;
        if (edgeKeys.has(key)) continue;
        edgeKeys.add(key);
        const role = EDGE_ROLES.includes(item.role as StudioEdgeRole) ? (item.role as StudioEdgeRole) : "reference";
        edges.push({ id: text(item.id, 80) || createStudioId("edge"), source, target, role });
    }
    const selectedIds = (Array.isArray(raw.selectedIds) ? raw.selectedIds : [])
        .filter((id): id is string => typeof id === "string" && nodeIds.has(id))
        .slice(0, 40);
    return {
        id: text(raw.id, 80) || createStudioId("project"),
        title: text(raw.title, 120).trim() || "未命名画布",
        createdAt: isoOr(raw.createdAt, stamp),
        updatedAt: isoOr(raw.updatedAt, stamp),
        nodes,
        edges,
        templateId: TEMPLATES.includes(raw.templateId as StudioProjectTemplate) ? (raw.templateId as StudioProjectTemplate) : "imported",
        origin: raw.origin === "legacy" ? "legacy" : "studio-next",
        backgroundMode: BACKGROUND_MODES.includes(raw.backgroundMode as StudioBackgroundMode) ? (raw.backgroundMode as StudioBackgroundMode) : "dots",
        showEdges: raw.showEdges !== false,
        minimapOpen: raw.minimapOpen !== false,
        selectedIds,
        chat: normalizeChat(raw.chat),
    };
}

export type StudioImportResult = { ok: true; project: StudioProject } | { ok: false; error: string };

/**
 * Parses an uploaded JSON file: studio-next exports, raw StudioProject JSON,
 * or legacy CanvasProject exports (nodes with `type` + connections).
 * Always returns a fresh project id so importing never overwrites existing work.
 */
export function parseStudioImport(raw: unknown, now: number = Date.now()): StudioImportResult {
    if (!isRecord(raw)) return { ok: false, error: "文件内容不是有效的画布 JSON。" };
    let candidate: Record<string, unknown> = raw;
    if (raw.format === "canvas-studio-next" && isRecord(raw.project)) {
        candidate = raw.project;
    } else if (Array.isArray(raw.projects) && raw.projects.length > 0) {
        const first = raw.projects[0];
        if (isRecord(first)) candidate = isRecord(first.project) ? first.project : first;
    }
    if (!Array.isArray(candidate.nodes)) return { ok: false, error: "缺少节点列表，无法识别为画布文件。" };
    const firstNode = candidate.nodes[0];
    const looksLegacy = isRecord(firstNode) && typeof firstNode.type === "string" && typeof firstNode.kind !== "string";
    const shape = looksLegacy && Array.isArray(candidate.connections) && !Array.isArray(candidate.edges)
        ? { ...candidate, edges: undefined }
        : candidate;
    const parsed = looksLegacy
        ? adaptLegacyProject({ ...shape, nodes: shape.nodes } as unknown as LegacyProjectLike)
        : normalizeStudioProject(candidate, { now });
    if (!parsed) return { ok: false, error: "画布数据损坏或不受支持。" };
    const stamp = new Date(now).toISOString();
    return {
        ok: true,
        project: {
            ...parsed,
            id: createStudioId("project"),
            createdAt: stamp,
            updatedAt: stamp,
            templateId: looksLegacy ? "imported" : parsed.templateId === "legacy" ? "imported" : parsed.templateId ?? "imported",
            origin: looksLegacy ? "legacy" : parsed.origin ?? "studio-next",
        },
    };
}

export function serializeStudioProject(project: StudioProject, now: number = Date.now()): string {
    return JSON.stringify({ format: "canvas-studio-next", version: 1, exportedAt: new Date(now).toISOString(), project }, null, 2);
}
