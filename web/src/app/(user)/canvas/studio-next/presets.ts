/*
 * Canvas Studio Next — prototype rebuilt for infinite-canvas, 2026-12-16.
 * Interaction and visual language reference: videvo-canvas-source Canvas Studio
 * (Copyright (C) 2023-2026 QuantumNous, AGPL-3.0-or-later; see project NOTICE and
 * https://github.com/QuantumNous/new-api). Original implementation adapted here;
 * no backend or paid model calls are made by this prototype.
 */
import type { StudioThumbPreset } from "./types";

export type ThumbPresetSpec = {
    label: string;
    /** Layered CSS gradients rendering a small cinematic placeholder scene. */
    background: string;
    /** Solid fallback swatch used by SVG mini-board covers. */
    swatch: [string, string];
};

export const THUMB_PRESETS: Record<StudioThumbPreset, ThumbPresetSpec> = {
    dune: {
        label: "晨雾沙丘",
        background: "radial-gradient(circle at 71% 30%, #ffe9c4 0 7%, rgba(255,233,196,0) 8%), radial-gradient(125% 62% at 46% 108%, #c68245 0 48%, rgba(198,130,69,0) 49%), linear-gradient(180deg, #2a1c1c 0%, #743f2f 44%, #d79a63 66%, #623726 100%)",
        swatch: ["#e2a45c", "#5a3226"],
    },
    ocean: {
        label: "冷海雾光",
        background: "radial-gradient(75% 46% at 28% 18%, rgba(196,236,255,0.8), rgba(196,236,255,0) 62%), radial-gradient(110% 46% at 50% 104%, #0c3a4c 0 46%, rgba(12,58,76,0) 47%), linear-gradient(180deg, #082230 0%, #14566d 46%, #6fd6e8 62%, #0d3342 100%)",
        swatch: ["#67e8f9", "#0e3a4a"],
    },
    studio: {
        label: "白棚静物",
        background: "radial-gradient(58% 48% at 50% 32%, #f6f1e8 0 30%, rgba(246,241,232,0) 72%), radial-gradient(90% 60% at 50% 108%, #5a544a 0 42%, rgba(90,84,74,0) 43%), linear-gradient(160deg, #d9d2c5 0%, #989083 56%, #3a3733 100%)",
        swatch: ["#d9d2c5", "#4a443d"],
    },
    neon: {
        label: "霓虹夜色",
        background: "radial-gradient(56% 56% at 20% 32%, rgba(244,114,182,0.8), rgba(244,114,182,0) 62%), radial-gradient(58% 58% at 80% 70%, rgba(56,189,248,0.78), rgba(56,189,248,0) 62%), linear-gradient(140deg, #11081e 0%, #2a1053 54%, #090b1a 100%)",
        swatch: ["#e879f9", "#1b1040"],
    },
    forest: {
        label: "松林苔色",
        background: "radial-gradient(66% 56% at 70% 18%, rgba(190,242,100,0.38), rgba(190,242,100,0) 62%), radial-gradient(100% 50% at 50% 108%, #1e3a24 0 46%, rgba(30,58,36,0) 47%), linear-gradient(180deg, #0b1d14 0%, #14532d 55%, #3f6212 100%)",
        swatch: ["#4d7c0f", "#0d2418"],
    },
    rose: {
        label: "柔粉花影",
        background: "radial-gradient(48% 44% at 50% 38%, #ffe4e6 0 24%, rgba(255,228,230,0) 70%), radial-gradient(100% 50% at 50% 108%, #5b2338 0 42%, rgba(91,35,56,0) 43%), linear-gradient(150deg, #f7a8c8 0%, #b65a78 55%, #431a2a 100%)",
        swatch: ["#f472b6", "#7f2d4a"],
    },
    ice: {
        label: "冰川玻璃",
        background: "linear-gradient(135deg, #e6f4ff 0%, #7dd3fc 36%, #1d4ed8 72%, #0d1730 100%)",
        swatch: ["#7dd3fc", "#1e3a8a"],
    },
    ember: {
        label: "余烬暖调",
        background: "radial-gradient(58% 58% at 32% 68%, #fb923c 0 9%, rgba(251,146,60,0) 56%), linear-gradient(160deg, #1a0e09 0%, #7a2c12 55%, #f97316 100%)",
        swatch: ["#fb923c", "#7c2d12"],
    },
    mono: {
        label: "石墨单色",
        background: "radial-gradient(60% 50% at 50% 30%, rgba(255,255,255,0.16), rgba(255,255,255,0) 70%), linear-gradient(160deg, #3d3d44 0%, #18181b 60%, #09090b 100%)",
        swatch: ["#71717a", "#18181b"],
    },
};

export const THUMB_PRESET_KEYS = Object.keys(THUMB_PRESETS) as StudioThumbPreset[];

export function pickThumbPreset(seed: string): StudioThumbPreset {
    let hash = 2166136261;
    for (let i = 0; i < seed.length; i += 1) {
        hash ^= seed.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    return THUMB_PRESET_KEYS[Math.abs(hash) % THUMB_PRESET_KEYS.length] ?? "mono";
}

export type StudioModelOption = {
    id: string;
    name: string;
    kind: "image" | "video" | "agent";
    note: string;
};

export const IMAGE_MODELS: StudioModelOption[] = [
    { id: "seedream-4", name: "Seedream 4.0", kind: "image", note: "高一致性质感 · 原型" },
    { id: "flux-kontext", name: "FLUX.1 Kontext", kind: "image", note: "参考图编辑 · 原型" },
    { id: "imagen-4", name: "Imagen 4", kind: "image", note: "写实摄影 · 原型" },
];

export const VIDEO_MODELS: StudioModelOption[] = [
    { id: "kling-2.5", name: "Kling 2.5 Turbo", kind: "video", note: "5–10s 电影运镜 · 原型" },
    { id: "seedance-1", name: "Seedance 1.0 Pro", kind: "video", note: "多镜头叙事 · 原型" },
    { id: "sora-2", name: "Sora 2", kind: "video", note: "长镜头物理 · 原型" },
];

export const AGENT_MODELS: StudioModelOption[] = [
    { id: "director-pro", name: "Director Pro", kind: "agent", note: "分镜与提示词编排 · 原型" },
    { id: "director-lite", name: "Director Lite", kind: "agent", note: "快速整理画布 · 原型" },
];

export function findModelName(kind: "image" | "video" | "agent", id: string): string {
    const list = kind === "image" ? IMAGE_MODELS : kind === "video" ? VIDEO_MODELS : AGENT_MODELS;
    return list.find((item) => item.id === id)?.name ?? list[0].name;
}

export const RATIO_OPTIONS = [
    { id: "1:1", label: "1:1" },
    { id: "4:3", label: "4:3" },
    { id: "3:4", label: "3:4" },
    { id: "16:9", label: "16:9" },
    { id: "9:16", label: "9:16" },
] as const;

export const DURATION_OPTIONS = [5, 8, 10] as const;
export const COUNT_OPTIONS = [1, 2, 3, 4] as const;

export const AGENT_SUGGESTIONS = [
    "把这组节点拆成 4 个分镜",
    "帮我润色当前卡片的提示词",
    "给主视觉补两张风格参考",
] as const;
