/*
 * Canvas Studio Next — prototype rebuilt for infinite-canvas, 2026-12-16.
 * Interaction and visual language reference: videvo-canvas-source Canvas Studio
 * (Copyright (C) 2023-2026 QuantumNous, AGPL-3.0-or-later; see project NOTICE and
 * https://github.com/QuantumNous/new-api). Original implementation adapted here;
 * no backend or paid model calls are made by this prototype.
 */
export type StudioNodeKind = "text" | "image" | "video" | "audio";

export type StudioNodeStatus = "idle" | "generating" | "done" | "failed";

export type StudioThumbPreset =
    | "dune"
    | "ocean"
    | "studio"
    | "neon"
    | "forest"
    | "rose"
    | "ice"
    | "ember"
    | "mono";

export type StudioEdgeRole = "reference" | "prompt" | "first_frame" | "last_frame" | "continuation";

export type StudioNode = {
    id: string;
    kind: StudioNodeKind;
    title: string;
    x: number;
    y: number;
    width: number;
    height: number;
    status: StudioNodeStatus;
    /** Text-card body. */
    text?: string;
    /** Prompt attached to a generated/placeholder media card. */
    prompt?: string;
    /** Gradient art placeholder preset (no network assets needed). */
    thumb?: StudioThumbPreset;
    /** Data URL or remote URL for an uploaded image. */
    mediaUrl?: string;
    mediaName?: string;
    model?: string;
    ratioId?: string;
    duration?: number;
    tag?: string;
    /** Marks cards produced by the simulated prompt-bar generation. */
    generated?: boolean;
};

export type StudioEdge = {
    id: string;
    source: string;
    target: string;
    role?: StudioEdgeRole;
};

export type StudioChatMessage = {
    id: string;
    role: "user" | "assistant";
    text: string;
    createdAt: string;
};

export type StudioBackgroundMode = "dots" | "lines" | "blank";

export type StudioTemplateId = "brand-board" | "product-storyboard" | "narrative-ad";

export type StudioProjectTemplate = StudioTemplateId | "composer" | "blank" | "legacy" | "imported";

export type StudioProject = {
    id: string;
    title: string;
    createdAt: string;
    updatedAt: string;
    nodes: StudioNode[];
    edges: StudioEdge[];
    templateId?: StudioProjectTemplate;
    origin?: "studio-next" | "legacy";
    backgroundMode: StudioBackgroundMode;
    showEdges: boolean;
    minimapOpen: boolean;
    /** Initial selection hint (e.g. template brief card) so the prompt bar is discoverable. */
    selectedIds?: string[];
    chat: StudioChatMessage[];
};

export type StudioAttachment = {
    id: string;
    name: string;
    dataUrl?: string;
    size?: number;
};
