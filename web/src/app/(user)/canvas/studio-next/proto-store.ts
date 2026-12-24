/*
 * Canvas Studio Next — prototype rebuilt for infinite-canvas, 2026-12-16.
 * Derived from videvo-canvas-source Canvas Studio (Copyright (C) 2023-2026 QuantumNous,
 * AGPL-3.0-or-later; see project NOTICE). Original implementation; no paid API calls.
 */
"use client";

import { useEffect, useSyncExternalStore } from "react";

import type { LegacyProjectLike } from "./legacy";
import { adaptLegacyProject } from "./legacy";
import { normalizeStudioProject, parseStudioImport, serializeStudioProject } from "./project-io";
import { buildComposerGraph, buildTemplateGraph, createStudioId, deriveProjectTitle, getTemplateSpec, initialChatMessage } from "./templates";
import { STUDIO_TEMPLATES } from "./templates";
import type { StudioAttachment, StudioProject, StudioTemplateId } from "./types";

export const STUDIO_STORAGE_KEY = "infinite-canvas:canvas-studio-next:v1";

export type StudioState = {
    hydrated: boolean;
    seeded: boolean;
    projects: StudioProject[];
    hiddenLegacyIds: string[];
};

const EMPTY_STATE: StudioState = { hydrated: false, seeded: false, projects: [], hiddenLegacyIds: [] };
let currentState: StudioState = EMPTY_STATE;
const listeners = new Set<() => void>();
let persistTimer: ReturnType<typeof setTimeout> | null = null;

function emit(next: StudioState) {
    currentState = next;
    listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

export function getStudioState(): StudioState {
    return currentState;
}

export function getStudioProject(id: string): StudioProject | undefined {
    return currentState.projects.find((project) => project.id === id);
}

/** Builds the three demo canvases shown on first visit. */
export function createSeedProjects(now: number = Date.now()): StudioProject[] {
    const seeds: Array<{ templateId: StudioTemplateId; id: string; title: string; ageMs: number }> = [
        { templateId: "brand-board", id: "demo-brand-board", title: "晨雾茶事 · 品牌视觉板", ageMs: 2 * 60 * 60 * 1000 },
        { templateId: "product-storyboard", id: "demo-product-storyboard", title: "山系香水「雾岭」· 商品分镜", ageMs: 26 * 60 * 60 * 1000 },
        { templateId: "narrative-ad", id: "demo-narrative-ad", title: "城市夜行《夜行》· 叙事广告", ageMs: 3 * 24 * 60 * 60 * 1000 },
    ];
    return seeds.map((seed) => {
        const graph = buildTemplateGraph(seed.templateId);
        const stamp = new Date(now - seed.ageMs).toISOString();
        return {
            id: seed.id,
            title: seed.title,
            createdAt: stamp,
            updatedAt: stamp,
            nodes: graph.nodes,
            edges: graph.edges,
            templateId: seed.templateId,
            origin: "studio-next",
            backgroundMode: "dots",
            showEdges: true,
            minimapOpen: true,
            selectedIds: graph.selectedIds,
            chat: initialChatMessage(),
        } satisfies StudioProject;
    });
}

function writeStorage(immediate: boolean) {
    if (typeof window === "undefined") return;
    const write = () => {
        try {
            const payload = JSON.stringify({
                version: 1,
                seeded: currentState.seeded,
                projects: currentState.projects,
                hiddenLegacyIds: currentState.hiddenLegacyIds,
            });
            window.localStorage.setItem(STUDIO_STORAGE_KEY, payload);
        } catch {
            // Storage quota / privacy mode: keep in-memory prototype working.
        }
    };
    if (persistTimer) {
        clearTimeout(persistTimer);
        persistTimer = null;
    }
    if (immediate) {
        write();
        return;
    }
    persistTimer = setTimeout(() => {
        persistTimer = null;
        write();
    }, 140);
}

function readStorage(): StudioState | null {
    if (typeof window === "undefined") return null;
    try {
        const raw = window.localStorage.getItem(STUDIO_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as { version?: number; seeded?: boolean; projects?: unknown[]; hiddenLegacyIds?: unknown[] };
        if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.projects)) return null;
        const projects = parsed.projects
            .map((item) => normalizeStudioProject(item))
            .filter((item): item is StudioProject => item !== null);
        const hiddenLegacyIds = (Array.isArray(parsed.hiddenLegacyIds) ? parsed.hiddenLegacyIds : []).filter((id): id is string => typeof id === "string");
        return { hydrated: true, seeded: parsed.seeded !== false, projects, hiddenLegacyIds };
    } catch {
        return null;
    }
}

export function hydrateStudioStore(): void {
    if (currentState.hydrated || typeof window === "undefined") return;
    const stored = readStorage();
    if (stored) {
        emit(stored);
        return;
    }
    const now = Date.now();
    emit({ hydrated: true, seeded: true, projects: createSeedProjects(now), hiddenLegacyIds: [] });
    writeStorage(true);
}

export function useStudioStore(): StudioState {
    useEffect(() => {
        hydrateStudioStore();
    }, []);
    return useSyncExternalStore(subscribe, getStudioState, () => EMPTY_STATE);
}

function commit(next: StudioState, immediate = false) {
    emit(next);
    writeStorage(immediate);
}

function defaultTitle(template: StudioTemplateId | "composer" | "blank", explicit?: string, prompt?: string): string {
    if (explicit && explicit.trim()) return explicit.trim().slice(0, 120);
    if (template === "blank") return `未命名画布 ${currentState.projects.length + 1}`;
    if (template === "composer") return deriveProjectTitle(prompt ?? "", `未命名画布 ${currentState.projects.length + 1}`);
    return `${getTemplateSpec(template).name} · ${currentState.projects.length + 1}`;
}

export type CreateStudioProjectInput = {
    title?: string;
    template?: StudioTemplateId | "composer" | "blank";
    prompt?: string;
    mode?: "agent" | "video" | "image";
    attachments?: StudioAttachment[];
};

export function createStudioProject(input: CreateStudioProjectInput = {}): string {
    hydrateStudioStore();
    const template = input.template ?? "blank";
    const graph = template === "blank"
        ? { nodes: [], edges: [], selectedIds: [] }
        : template === "composer"
            ? buildComposerGraph({ prompt: input.prompt ?? "", mode: input.mode ?? "agent", attachments: input.attachments })
            : buildTemplateGraph(template);
    const now = new Date().toISOString();
    const project: StudioProject = {
        id: createStudioId("project"),
        title: defaultTitle(template, input.title, input.prompt),
        createdAt: now,
        updatedAt: now,
        nodes: graph.nodes,
        edges: graph.edges,
        templateId: template,
        origin: "studio-next",
        backgroundMode: "dots",
        showEdges: true,
        minimapOpen: true,
        selectedIds: graph.selectedIds,
        chat: initialChatMessage(),
    };
    commit({ ...currentState, projects: [project, ...currentState.projects] }, true);
    return project.id;
}

/** Adapts a legacy CanvasProject into studio-next storage the first time it is opened. */
export function addLegacyStudioProject(raw: LegacyProjectLike, fallbackId?: string): string | null {
    hydrateStudioStore();
    const adapted = adaptLegacyProject(raw, fallbackId);
    if (!adapted) return null;
    const existing = currentState.projects.find((project) => project.id === adapted.id);
    if (existing) return existing.id;
    commit({ ...currentState, projects: [...currentState.projects, adapted] }, true);
    return adapted.id;
}

/** Copies a legacy project into studio-next storage with an optional new title. */
export function adoptLegacyStudioProject(raw: LegacyProjectLike, fallbackId?: string, title?: string): string | null {
    hydrateStudioStore();
    const adapted = adaptLegacyProject(raw, fallbackId);
    if (!adapted) return null;
    const next = title && title.trim() ? { ...adapted, title: title.trim().slice(0, 120), updatedAt: new Date().toISOString() } : adapted;
    const exists = currentState.projects.some((project) => project.id === next.id);
    const projects = exists
        ? currentState.projects.map((project) => (project.id === next.id ? next : project))
        : [next, ...currentState.projects];
    commit({ ...currentState, projects }, true);
    return next.id;
}

export function updateStudioProject(id: string, patch: Partial<StudioProject>, options: { touch?: boolean } = {}): void {
    hydrateStudioStore();
    let changed = false;
    const projects = currentState.projects.map((project) => {
        if (project.id !== id) return project;
        changed = true;
        return { ...project, ...patch, updatedAt: options.touch === false ? project.updatedAt : new Date().toISOString() };
    });
    if (!changed) return;
    commit({ ...currentState, projects });
}

export function renameStudioProject(id: string, title: string): boolean {
    const clean = title.trim().slice(0, 120);
    if (!clean) return false;
    hydrateStudioStore();
    let changed = false;
    const projects = currentState.projects.map((project) => {
        if (project.id !== id) return project;
        changed = true;
        return { ...project, title: clean, updatedAt: new Date().toISOString() };
    });
    if (!changed) return false;
    commit({ ...currentState, projects });
    return true;
}

export function deleteStudioProject(id: string): void {
    hydrateStudioStore();
    const projects = currentState.projects.filter((project) => project.id !== id);
    const hiddenLegacyIds = currentState.hiddenLegacyIds.includes(id) ? currentState.hiddenLegacyIds : [...currentState.hiddenLegacyIds, id];
    commit({ ...currentState, projects, hiddenLegacyIds }, true);
}

export function duplicateStudioProject(id: string): string | null {
    hydrateStudioStore();
    const source = currentState.projects.find((project) => project.id === id);
    if (!source) return null;
    const nodeIdMap = new Map<string, string>();
    const nodes = source.nodes.map((node) => {
        const nextId = createStudioId(node.kind);
        nodeIdMap.set(node.id, nextId);
        return { ...node, id: nextId };
    });
    const edges = source.edges
        .map((edge) => {
            const from = nodeIdMap.get(edge.source);
            const to = nodeIdMap.get(edge.target);
            return from && to ? { ...edge, id: createStudioId("edge"), source: from, target: to } : null;
        })
        .filter((edge): edge is NonNullable<typeof edge> => edge !== null);
    const now = new Date().toISOString();
    const copy: StudioProject = {
        ...source,
        id: createStudioId("project"),
        title: `${source.title} · 副本`.slice(0, 120),
        createdAt: now,
        updatedAt: now,
        nodes,
        edges,
        selectedIds: (source.selectedIds ?? []).map((oldId) => nodeIdMap.get(oldId)).filter((value): value is string => Boolean(value)),
    };
    commit({ ...currentState, projects: [copy, ...currentState.projects] }, true);
    return copy.id;
}

export function importStudioProject(raw: unknown): { ok: true; id: string } | { ok: false; error: string } {
    hydrateStudioStore();
    const parsed = parseStudioImport(raw);
    if (!parsed.ok) return parsed;
    commit({ ...currentState, projects: [parsed.project, ...currentState.projects] }, true);
    return { ok: true, id: parsed.project.id };
}

export function exportStudioProject(id: string): string | null {
    const project = getStudioProject(id);
    return project ? serializeStudioProject(project) : null;
}

export { STUDIO_TEMPLATES };
