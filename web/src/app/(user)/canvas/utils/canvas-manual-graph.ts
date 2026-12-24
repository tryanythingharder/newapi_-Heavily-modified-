/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
// Adapted for the full editor from Canvas Studio's canvas-workspace and use-canvas-tasks, 2026-12-15.
import { nanoid } from "nanoid";
import { CanvasNodeType, type CanvasConnection, type CanvasNodeData, type CanvasNodeMetadata } from "../types";
import { fromGraph, type Graph } from "../videvo/graph";
import { buildStarterTemplateGraph, type StarterTemplateId } from "../videvo/lib/templates";
import { computeRightContinuationPosition } from "../videvo/lib/node-layout";
import { canvasGeometry } from "./canvas-manual";
import { getNodeBounds } from "./canvas-group";

export const templateNames: Record<StarterTemplateId, string> = {
    "first-last-transition": "首尾帧转场",
    "style-quad-draw": "四宫格风格探索",
    "three-shot-ad": "三镜头广告分镜",
};

const templateLabels: Record<string, string> = {
    "First frame": "首帧", "Last frame": "尾帧", "Transition video": "转场视频", "Transition shot": "转场镜头",
    "Shared prompt": "共享提示词", "Style grid": "四宫格风格探索", "Cinematic Realism": "电影写实", "Stylized Anime": "动漫风格", "Cyberpunk Neon": "赛博霓虹", "Vintage Film": "复古胶片",
    "Ad brief": "广告需求", "Ad storyboard": "广告分镜", "Shot 1 · Hook": "镜头 1 · 开场", "Shot 2 · Product": "镜头 2 · 产品", "Shot 3 · Closing": "镜头 3 · 收尾",
    "Opening hook shot: grab viewer attention immediately with dynamic camera motion and crisp dramatic lighting.": "开场镜头，用有动感的运镜和鲜明的戏剧光影迅速吸引观众。",
    "Hero product reveal shot: smooth close-up showcase highlighting key details, materials, and clean studio lighting.": "产品亮相，用平滑的特写运镜和简洁的棚拍布光突出细节与材质。",
    "Closing call-to-action shot: balanced hero framing with gentle pull-back and clean space for brand sign-off.": "收尾镜头，产品主体构图均衡，镜头轻轻拉远，为品牌标识和行动号召留白。",
};

export function buildCanvasTemplate(templateId: StarterTemplateId, existing: CanvasNodeData[]) {
    const graph = buildStarterTemplateGraph(templateId, key => templateLabels[key] ?? key);
    const { nodes, connections } = fromGraph(graph);
    if (existing.length) {
        const bounds = getNodeBounds(existing);
        const start = getNodeBounds(nodes);
        for (const node of nodes) {
            node.position.x += Math.round(bounds.left - start.left);
            node.position.y += Math.round(bounds.bottom + 120 - start.top);
        }
    }
    return { nodes, connections, selectedIds: graph.selectedIds };
}

// Copies are independent of running tasks, but keep local media, workflow settings and internal references.
export function duplicateCanvasSelection({ nodes, connections }: Graph, selected: Set<string>) {
    const copied = new Set(selected);
    for (const node of nodes) if (node.metadata?.groupId && selected.has(node.metadata.groupId)) copied.add(node.id);
    for (const node of nodes) if (copied.has(node.id)) node.metadata?.batchChildIds?.forEach(id => copied.add(id));
    const source = nodes.filter(node => copied.has(node.id));
    const ids = new Map(source.map(node => [node.id, nanoid()]));
    const edgeIds = new Map<string, string>();
    const edges = connections.flatMap(edge => {
        const fromNodeId = ids.get(edge.fromNodeId), toNodeId = ids.get(edge.toNodeId);
        if (!fromNodeId || !toNodeId) return [];
        const id = nanoid();
        edgeIds.set("edge:" + edge.id, "edge:" + id);
        return [{ ...edge, id, fromNodeId, toNodeId }];
    });
    const selectedIds: string[] = [];
    const clones = source.map(node => {
        const id = ids.get(node.id)!;
        const metadata: CanvasNodeMetadata = structuredClone(node.metadata ?? {});
        for (const key of ["groupId", "batchRootId", "primaryImageId", "firstFrameNodeId", "lastFrameNodeId", "referenceAudioNodeId", "mimoVoiceCloneAudioNodeId"] as const) {
            const old = metadata[key];
            if (old) metadata[key] = ids.get(old);
        }
        const remapIds = (values: string[]) => values.flatMap(key => ids.get(key) ?? []);
        if (metadata.batchChildIds) metadata.batchChildIds = remapIds(metadata.batchChildIds);
        if (metadata.klingImageNodeIds) metadata.klingImageNodeIds = remapIds(metadata.klingImageNodeIds);
        for (const part of metadata.klingMultiPrompt ?? []) if (part.textNodeId) part.textNodeId = ids.get(part.textNodeId);
        for (const part of metadata.klingElementList ?? []) if (part.nodeIds) part.nodeIds = remapIds(part.nodeIds);
        if (metadata.status === "loading" || metadata.status === "stopping" || metadata.status === "stopped") {
            metadata.status = metadata.content ? "success" : "idle";
            delete metadata.errorDetails;
        }
        for (const key of ["clientTaskId", "generationRunId", "remoteTaskId", "taskBackend", "taskPollFailure", "taskPollFailures", "startedAt", "progress", "imageTaskId", "imageTaskResultId", "audioTaskId", "audioTaskResultId", "videoTaskId", "videoTaskVideoId"] as const) delete metadata[key];
        const extra = metadata.videvo;
        if (extra) {
            if (extra.status === "queued" || extra.status === "running") extra.status = "idle";
            for (const key of ["taskId", "clientRequestId", "estimatedCost", "actualQuota", "billingStatus", "refundHint"] as const) delete extra[key];
            if (extra.refOrder) extra.refOrder = extra.refOrder.flatMap(key => key.startsWith("edge:") ? edgeIds.get(key) ?? [] : key);
        }
        if (!metadata.groupId && !metadata.batchRootId) selectedIds.push(id);
        return { ...node, id, metadata, position: { x: node.position.x + 36, y: node.position.y + 36 }, title: metadata.groupId ? node.title : node.title + " (2)" };
    });
    return { nodes: clones, connections: edges, selectedIds };
}

export function buildCanvasFrameGraph(source: CanvasNodeData, frame: CanvasNodeData, existing: CanvasNodeData[], continueVideo = false) {
    const nodes = [frame];
    const connections: CanvasConnection[] = [{ id: nanoid(), fromNodeId: source.id, toNodeId: frame.id, role: "continuation" }];
    if (!continueVideo) return { nodes, connections, selectedId: frame.id };
    const { model, channelId, workflowRef, size, seconds, quality, vquality, generateAudio, prompt, negativePrompt, videvo } = source.metadata ?? {};
    const next: CanvasNodeData = {
        id: nanoid(), type: CanvasNodeType.Video, title: source.title + " · 下一镜头",
        width: source.width, height: source.height,
        position: computeRightContinuationPosition(canvasGeometry(frame), source, [...existing, frame].map(canvasGeometry)),
        metadata: { status: "idle", content: "", firstFrameNodeId: frame.id, count: 1, model, channelId, workflowRef, size, seconds, quality, vquality, generateAudio, prompt, negativePrompt,
            videvo: { stylePreset: videvo?.stylePreset, genParams: videvo?.genParams && { ...videvo.genParams, count: 1, mode: "first_frame" } },
        },
    };
    nodes.push(next);
    connections.push({ id: nanoid(), fromNodeId: frame.id, toNodeId: next.id, role: "first_frame" });
    return { nodes, connections, selectedId: next.id };
}
