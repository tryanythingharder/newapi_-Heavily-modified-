/*
 * Canvas Studio Next — prototype rebuilt for infinite-canvas, 2026-12-16.
 * Storyboard template ideas adapted from videvo-canvas-source Canvas Studio
 * (Copyright (C) 2023-2026 QuantumNous, AGPL-3.0-or-later; see project NOTICE).
 */
import { pickThumbPreset } from "./presets";
import type {
    StudioAttachment,
    StudioChatMessage,
    StudioEdge,
    StudioEdgeRole,
    StudioNode,
    StudioNodeKind,
    StudioTemplateId,
    StudioThumbPreset,
} from "./types";

let idSequence = 0;

export function createStudioId(prefix: string): string {
    idSequence += 1;
    return `${prefix}_${Date.now().toString(36)}${idSequence.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function initialChatMessage(): StudioChatMessage[] {
    return [
        {
            id: createStudioId("msg"),
            role: "assistant",
            text: "你好，我是 Director Agent。可以让我拆解分镜、润色卡片提示词，或根据选中的节点补全下一镜。当前为原型演示，不会调用真实付费模型。",
            createdAt: new Date().toISOString(),
        },
    ];
}

export type StudioTemplateSpec = {
    id: StudioTemplateId;
    name: string;
    english: string;
    description: string;
    badge: string;
    accent: StudioThumbPreset;
};

export const STUDIO_TEMPLATES: StudioTemplateSpec[] = [
    {
        id: "brand-board",
        name: "品牌视觉板",
        english: "Brand Visual Board",
        description: "把品牌命题拆成主视觉、色卡、包装与短片，一张画布定调整套视觉。",
        badge: "6 节点 · 7 连线",
        accent: "dune",
    },
    {
        id: "product-storyboard",
        name: "商品分镜",
        english: "Product Storyboard",
        description: "从卖点脚本到四格镜头，再串成一支完整的商品短片。",
        badge: "6 节点 · 8 连线",
        accent: "forest",
    },
    {
        id: "narrative-ad",
        name: "叙事广告",
        english: "Narrative Ad",
        description: "三幕式叙事结构：启程、转折、归途，逐镜推进情绪与节奏。",
        badge: "5 节点 · 6 连线",
        accent: "neon",
    },
];

export function getTemplateSpec(id: StudioTemplateId): StudioTemplateSpec {
    return STUDIO_TEMPLATES.find((item) => item.id === id) ?? STUDIO_TEMPLATES[0];
}

export const NODE_SIZE = {
    text: { width: 300, height: 210 },
    image: { width: 280, height: 300 },
    video: { width: 340, height: 220 },
    audio: { width: 300, height: 140 },
} as const;

type NodeInput = {
    kind: StudioNodeKind;
    title: string;
    x: number;
    y: number;
    width?: number;
    height?: number;
    status?: StudioNode["status"];
    text?: string;
    prompt?: string;
    thumb?: StudioThumbPreset;
    mediaUrl?: string;
    mediaName?: string;
    model?: string;
    ratioId?: string;
    duration?: number;
    tag?: string;
};

function makeNode(input: NodeInput): StudioNode {
    const size = NODE_SIZE[input.kind];
    const node: StudioNode = {
        id: createStudioId(input.kind),
        kind: input.kind,
        title: input.title,
        x: input.x,
        y: input.y,
        width: input.width ?? size.width,
        height: input.height ?? size.height,
        status: input.status ?? (input.kind === "text" ? "done" : "idle"),
        thumb: input.kind === "text" ? undefined : input.thumb ?? pickThumbPreset(input.title),
    };
    if (input.text !== undefined) node.text = input.text;
    if (input.prompt !== undefined) node.prompt = input.prompt;
    if (input.mediaUrl !== undefined) node.mediaUrl = input.mediaUrl;
    if (input.mediaName !== undefined) node.mediaName = input.mediaName;
    if (input.model !== undefined) node.model = input.model;
    if (input.ratioId !== undefined) node.ratioId = input.ratioId;
    if (input.duration !== undefined) node.duration = input.duration;
    if (input.tag !== undefined) node.tag = input.tag;
    return node;
}

function link(source: StudioNode, target: StudioNode, role: StudioEdgeRole = "reference"): StudioEdge {
    return { id: createStudioId("edge"), source: source.id, target: target.id, role };
}

export type StudioTemplateGraph = {
    nodes: StudioNode[];
    edges: StudioEdge[];
    selectedIds: string[];
};

/**
 * Builds the initial node/edge graph for one of the three starter templates.
 * Pure (only id generation) so layout and connection counts are unit-testable.
 */
export function buildTemplateGraph(templateId: StudioTemplateId): StudioTemplateGraph {
    if (templateId === "product-storyboard") {
        const brief = makeNode({
            kind: "text",
            title: "商品卖点脚本",
            x: 80,
            y: 262,
            width: 300,
            height: 250,
            tag: "Brief",
            text: "山系香水「雾岭」30ml\n\n镜头 01 开场：晨雾漫过松林，瓶身若隐若现\n镜头 02 特写：玻璃折射冷光，水珠缓慢滑落\n镜头 03 场景：木质桌面与苔藓，自然侧逆光\n镜头 04 收束：产品居中，大面积留白与品牌字样",
        });
        const shot1 = makeNode({
            kind: "image",
            title: "镜头 01 · 开场",
            x: 460,
            y: 60,
            width: 260,
            height: 270,
            status: "done",
            thumb: "forest",
            prompt: "清晨薄雾漫过松林，香水瓶身若隐若现，长焦压缩，冷绿色调",
            tag: "Shot 01",
            model: "seedream-4",
            ratioId: "4:3",
        });
        const shot2 = makeNode({
            kind: "image",
            title: "镜头 02 · 特写",
            x: 762,
            y: 60,
            width: 260,
            height: 270,
            status: "done",
            thumb: "ice",
            prompt: "微距特写，玻璃瓶身折射冷光，水珠沿瓶壁缓慢滑落",
            tag: "Shot 02",
            model: "seedream-4",
            ratioId: "4:3",
        });
        const shot3 = makeNode({
            kind: "image",
            title: "镜头 03 · 场景",
            x: 460,
            y: 392,
            width: 260,
            height: 270,
            status: "done",
            thumb: "dune",
            prompt: "木质桌面与湿润苔藓，香水静置其中，午后侧逆光与柔和阴影",
            tag: "Shot 03",
            model: "flux-kontext",
            ratioId: "4:3",
        });
        const shot4 = makeNode({
            kind: "image",
            title: "镜头 04 · 收束",
            x: 762,
            y: 392,
            width: 260,
            height: 270,
            status: "done",
            thumb: "studio",
            prompt: "白棚静物，产品居中，大面积留白，底部预留品牌字样位置",
            tag: "Shot 04",
            model: "flux-kontext",
            ratioId: "4:3",
        });
        const film = makeNode({
            kind: "video",
            title: "成片 · 18s",
            x: 1096,
            y: 232,
            width: 340,
            height: 220,
            status: "idle",
            thumb: "ocean",
            prompt: "将四格镜头剪成一支 18 秒商品短片：晨雾开场 → 冷光特写 → 场景铺陈 → 留白收束，节奏克制高级",
            tag: "Video",
            model: "kling-2.5",
            ratioId: "16:9",
            duration: 10,
        });
        return {
            nodes: [brief, shot1, shot2, shot3, shot4, film],
            edges: [
                link(brief, shot1, "prompt"),
                link(brief, shot2, "prompt"),
                link(brief, shot3, "prompt"),
                link(brief, shot4, "prompt"),
                link(shot1, film, "first_frame"),
                link(shot2, film, "reference"),
                link(shot3, film, "reference"),
                link(shot4, film, "last_frame"),
            ],
            selectedIds: [brief.id],
        };
    }

    if (templateId === "narrative-ad") {
        const script = makeNode({
            kind: "text",
            title: "三幕叙事脚本",
            x: 80,
            y: 226,
            width: 300,
            height: 280,
            tag: "Script",
            text: "《夜行》30 秒叙事广告\n\n第一幕 · 启程（0–8s）：城市入夜，主角戴上耳机走入霓虹\n第二幕 · 转折（8–20s）：镜头跟随穿过街巷，光影流转\n第三幕 · 归途（20–30s）：天台上 city pop 响起，定格品牌 logo",
        });
        const still1 = makeNode({
            kind: "image",
            title: "第一幕 · 启程",
            x: 460,
            y: 74,
            width: 270,
            height: 290,
            status: "done",
            thumb: "neon",
            prompt: "雨夜霓虹街头，主角戴上耳机走入镜头，赛博青与洋红对撞，电影感广角",
            tag: "Act 01",
            model: "seedream-4",
            ratioId: "3:4",
        });
        const scene = makeNode({
            kind: "image",
            title: "参考 · 霓虹街巷",
            x: 460,
            y: 404,
            width: 270,
            height: 250,
            status: "done",
            thumb: "ice",
            prompt: "潮湿街巷倒映霓虹招牌，低机位纵深构图，冷蓝主调",
            tag: "Ref",
            model: "flux-kontext",
            ratioId: "4:3",
        });
        const turn = makeNode({
            kind: "video",
            title: "第二幕 · 转折 · 6s",
            x: 806,
            y: 110,
            width: 340,
            height: 220,
            status: "done",
            thumb: "ocean",
            prompt: "手持跟拍穿过街巷，光影快速流转，慢动作回眸，情绪由压抑转向释放",
            tag: "Video",
            model: "seedance-1",
            ratioId: "16:9",
            duration: 8,
        });
        const outro = makeNode({
            kind: "video",
            title: "结尾标版 · 4s",
            x: 1210,
            y: 250,
            width: 340,
            height: 220,
            status: "idle",
            thumb: "ember",
            prompt: "夜色天台，城市灯海虚化，品牌 logo 随节拍缓慢亮起，留白两秒后淡出",
            tag: "Video",
            model: "kling-2.5",
            ratioId: "16:9",
            duration: 5,
        });
        return {
            nodes: [script, still1, scene, turn, outro],
            edges: [
                link(script, still1, "prompt"),
                link(script, turn, "prompt"),
                link(still1, turn, "first_frame"),
                link(scene, turn, "reference"),
                link(turn, outro, "continuation"),
                link(script, outro, "prompt"),
            ],
            selectedIds: [script.id],
        };
    }

    // brand-board (default)
    const brief = makeNode({
        kind: "text",
        title: "品牌命题",
        x: 80,
        y: 196,
        width: 300,
        height: 220,
        tag: "Brief",
        text: "为「山雾茶事」建立一套克制、有呼吸感的品牌视觉：晨雾、粗陶、留白，以及一抹暖金。\n\n关键词：自然 / 静谧 / 手作 / 高级感",
    });
    const keyVisual = makeNode({
        kind: "image",
        title: "主视觉 · 晨雾",
        x: 460,
        y: 66,
        width: 280,
        height: 320,
        status: "done",
        thumb: "dune",
        prompt: "晨雾中的茶山与粗陶茶器，暖金日出逆光，大面积留白，东方极简品牌主视觉",
        tag: "Key Visual",
        model: "seedream-4",
        ratioId: "3:4",
    });
    const palette = makeNode({
        kind: "image",
        title: "品牌色卡",
        x: 778,
        y: 66,
        width: 280,
        height: 320,
        status: "done",
        thumb: "studio",
        prompt: "品牌色卡与字体规范：雾白、岩灰、陶土、暖金，纸张肌理，俯拍静物",
        tag: "Palette",
        model: "flux-kontext",
        ratioId: "3:4",
    });
    const packageShot = makeNode({
        kind: "image",
        title: "包装静物",
        x: 1096,
        y: 66,
        width: 280,
        height: 320,
        status: "done",
        thumb: "forest",
        prompt: "粗陶茶罐与亚麻布包装静物，苔藓点缀，侧逆光，深绿色调",
        tag: "Packaging",
        model: "flux-kontext",
        ratioId: "3:4",
    });
    const film = makeNode({
        kind: "video",
        title: "品牌短片 · 15s",
        x: 778,
        y: 470,
        width: 340,
        height: 220,
        status: "done",
        thumb: "ember",
        prompt: "镜头缓慢推近粗陶茶罐，晨雾散开，暖金光线掠过品牌标识，15 秒品牌情绪短片",
        tag: "Video",
        model: "kling-2.5",
        ratioId: "16:9",
        duration: 10,
    });
    const social = makeNode({
        kind: "image",
        title: "社媒横版",
        x: 1200,
        y: 470,
        width: 240,
        height: 220,
        status: "idle",
        thumb: "ice",
        prompt: "品牌主视觉的 16:9 社媒横版延展，右上角预留标题",
        tag: "Social",
        model: "seedream-4",
        ratioId: "16:9",
    });
    return {
        nodes: [brief, keyVisual, palette, packageShot, film, social],
        edges: [
            link(brief, keyVisual, "prompt"),
            link(brief, palette, "prompt"),
            link(brief, packageShot, "prompt"),
            link(keyVisual, film, "first_frame"),
            link(palette, film, "reference"),
            link(packageShot, film, "reference"),
            link(keyVisual, social, "reference"),
        ],
        selectedIds: [brief.id],
    };
}

export function deriveProjectTitle(raw: string, fallback: string): string {
    const line = raw.replace(/\s+/g, " ").trim();
    if (!line) return fallback;
    return line.length > 18 ? `${line.slice(0, 18)}…` : line;
}

export type ComposerMode = "agent" | "video" | "image";

/** Graph created from the Hub composer: a text brief plus image/video cards and uploads. */
export function buildComposerGraph(input: {
    prompt: string;
    mode: ComposerMode;
    attachments?: StudioAttachment[];
}): StudioTemplateGraph {
    const prompt = input.prompt.trim() || "从一张空白画布开始，把想法拆成画面与镜头。";
    const attachments = (input.attachments ?? []).filter((item) => item && typeof item.name === "string");
    const brief = makeNode({
        kind: "text",
        title: "创作起点",
        x: 80,
        y: 200,
        width: 300,
        height: 220,
        tag: "Prompt",
        text: prompt,
    });
    const image = makeNode({
        kind: "image",
        title: "画面 · 主视觉",
        x: 460,
        y: 76,
        width: 300,
        height: 340,
        status: "idle",
        thumb: pickThumbPreset(prompt + "image"),
        prompt,
        tag: "Image",
        model: "seedream-4",
        ratioId: "3:4",
    });
    const video = makeNode({
        kind: "video",
        title: input.mode === "video" ? "镜头 · 主视频" : "动态 · 镜头",
        x: 846,
        y: 180,
        width: 340,
        height: 220,
        status: "idle",
        thumb: "ocean",
        prompt,
        tag: "Video",
        model: "kling-2.5",
        ratioId: "16:9",
        duration: 8,
    });
    const nodes: StudioNode[] = [brief, image, video];
    const edges: StudioEdge[] = [link(brief, image, "prompt"), link(brief, video, "prompt"), link(image, video, "reference")];
    attachments.slice(0, 4).forEach((attachment, index) => {
        const upload = makeNode({
            kind: "image",
            title: attachment.name.replace(/\.[a-z0-9]+$/i, "").slice(0, 24) || "上传参考",
            x: 1210,
            y: 60 + index * 300,
            width: 240,
            height: 240,
            status: attachment.dataUrl ? "done" : "idle",
            thumb: pickThumbPreset(attachment.name + index),
            mediaUrl: attachment.dataUrl,
            mediaName: attachment.name,
            tag: "Upload",
            prompt: `参考上传素材「${attachment.name}」`,
        });
        nodes.push(upload);
        edges.push(link(brief, upload, "reference"));
        edges.push(link(upload, image, "reference"));
    });
    return { nodes, edges, selectedIds: [brief.id] };
}

export const STARTER_TEMPLATE_IDS: StudioTemplateId[] = STUDIO_TEMPLATES.map((item) => item.id);
