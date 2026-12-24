import { nanoid } from "nanoid";
import type { CanvasProject } from "../stores/use-canvas-store";
import { CanvasNodeType as Kind, type CanvasNodeData as Card, type CanvasNodeMetadata, type CanvasProjectFields } from "../types";
import { isAllowedPersistedUrl, MAX_CANVAS_EDGES, MAX_CANVAS_NODES, sanitizeAndValidateDocument } from "./schema";
import { MAX_NODE_INLINE_REFS, MAX_NODE_RESULT_HISTORY, type CanvasDocumentV1, type CanvasEdgeRole, type CanvasGraphSnapshot, type CanvasInlineRef, type CanvasMediaRef, type CanvasNodeKind, type CanvasNodeResultHistoryEntry, type CanvasPersistedNode } from "./types";
import { orderCanvasRefEntries, pruneNodeRefOrder } from "./lib/ref-order";

export type Project = CanvasProject & CanvasProjectFields;
export type Graph = Pick<Project, "nodes" | "connections">;
const kinds = { image: Kind.Image, video: Kind.Video, audio: Kind.Audio, text: Kind.Text, group: Kind.Group };

export function needsFullEditor(project: Pick<Project, "nodes" | "pendingAgentRequest">) {
    return Boolean(project.pendingAgentRequest) || project.nodes.some(({type, metadata: m}) =>
        !Object.hasOwn(kinds, type) || m?.isBatchRoot || m?.batchRootId || m?.batchChildIds?.length || m?.workflowRef ||
        m?.status === "loading" || m?.status === "stopping");
}

export function mediaFields(media?: CanvasMediaRef) {
    return {
        content: media?.source === "external-url" ? media.url : media?.source === "task-artifact" ? media.cachedUrl : undefined,
        storageKey: media?.source === "local-blob" ? media.blobId : undefined,
        mimeType: media?.mimeType,
        bytes: media?.source === "local-blob" ? media.bytes : undefined,
    };
}

export function fromNode({ id, type, position, width, height, data }: CanvasPersistedNode): Card {
    const { kind, title, groupId, text, progress, naturalWidth, naturalHeight, startedAt, ...videvo } = data;
    const { genParams: params, status, media, videoDuration, audioDuration } = videvo;
    const duration = videoDuration ?? audioDuration;
    // 原版任务标识保留作历史记录，不能交给宿主轮询或重提。
    return { id, type: kinds[type], title, position: { ...position }, width, height, metadata: {
        groupId, progress, naturalWidth, naturalHeight, startedAt, videvo,
        ...mediaFields(media), ...(kind === "text" ? { content: text } : {}),
        durationMs: duration === undefined ? undefined : duration * 1000,
        status: status === "succeeded" ? "success" : status === "failed" ? "error" : status === "idle" ? "idle" : undefined,
        errorDetails: data.error, prompt: params?.prompt, model: params?.modelId, negativePrompt: params?.negativePrompt,
        mode: params?.mode, count: params?.count, seconds: params ? String(params.duration) : undefined,
        size: params?.ratioId, quality: params?.resolutionId,
    } };
}

function currentMedia(card: Card): CanvasMediaRef | undefined {
    const { videvo, storageKey, content, mimeType, bytes } = card.metadata || {};
    const original = videvo?.media;
    if (card.type === Kind.Text || card.type === Kind.Group) return original;
    if (storageKey) {
        if (original?.source === "local-blob" && original.blobId === storageKey) return original;
        if (!storageKey.startsWith("server:") || !content || !isAllowedPersistedUrl(content)) {
            return { source: "local-blob", blobId: storageKey, name: card.title, mimeType: mimeType || "", bytes: bytes || 0 };
        }
    }
    if (original && content === mediaFields(original).content) return original;
    if (!content) return undefined;
    if (!isAllowedPersistedUrl(content)) throw new Error("节点含临时媒体地址，请改用 ZIP 完整备份");
    return { source: "external-url", url: content, mimeType };
}

export function toNode(card: Card): CanvasPersistedNode {
    const { id, title, type, width, height, position, metadata: m = {} } = card;
    if (!Object.hasOwn(kinds, type)) throw new Error("高级节点请使用 ZIP 完整备份");
    const kind = type as CanvasNodeKind;
    const extra = m.videvo;
    const params = extra?.genParams;
    const genParams = params || ((kind === "image" || kind === "video") && (m.prompt || m.model)) ? {
        ...params, kind: params?.kind ?? (kind === "video" ? "v" as const : "i" as const),
        groupId: params?.groupId ?? "", modelId: m.model ?? params?.modelId ?? "", mode: m.mode ?? params?.mode ?? "",
        prompt: m.prompt ?? params?.prompt ?? "", negativePrompt: m.negativePrompt ?? params?.negativePrompt,
        ratioId: m.size ?? params?.ratioId ?? "", resolutionId: m.quality ?? params?.resolutionId ?? "",
        count: m.count ?? params?.count ?? 1, generateAudio: m.generateAudio != null ? m.generateAudio === "true" : params?.generateAudio ?? false,
        duration: Number(m.seconds) || params?.duration || 0,
    } : undefined;
    const duration = m.durationMs == null ? undefined : m.durationMs / 1000;
    return { id, position: { ...position }, width, height, type: kind, data: {
        ...extra, kind, title, groupId: m.groupId, text: kind === "text" ? m.content : undefined,
        naturalWidth: m.naturalWidth, naturalHeight: m.naturalHeight, progress: m.progress, startedAt: m.startedAt,
        status: m.status === "success" ? "succeeded" : m.status === "error" ? "failed" : m.status === "idle" ? "idle" : extra?.status,
        error: m.errorDetails ?? extra?.error, genParams, media: currentMedia(card),
        audioDuration: kind === "audio" ? duration ?? extra?.audioDuration : extra?.audioDuration,
        videoDuration: kind === "video" ? duration || extra?.videoDuration : extra?.videoDuration,
    } };
}

export function fromGraph({ nodes, edges }: CanvasGraphSnapshot): Graph {
    const cards = nodes.map(fromNode);
    const byId = new Map(cards.map(card => [card.id, card]));
    const connections = edges.map(({id, source, target, role}) => {
        const m = byId.get(target)?.metadata;
        if (m && role === "first_frame") m.firstFrameNodeId = source;
        if (m && role === "last_frame") m.lastFrameNodeId = source;
        return { id, fromNodeId: source, toNodeId: target, role };
    });
    return { nodes: cards, connections };
}

export function toEdges({nodes, connections}: Graph) {
    const byId = new Map(nodes.map(card => [card.id, card]));
    return connections.map(({id, fromNodeId: source, toNodeId: target, role}) => {
        const m = byId.get(target)?.metadata;
        const inferred: CanvasEdgeRole = m?.firstFrameNodeId === source ? "first_frame" : m?.lastFrameNodeId === source ? "last_frame" :
            byId.get(source)?.type === Kind.Text ? "prompt" : "reference";
        return {id, source, target, role: role ?? inferred};
    });
}

export function fromDocument(doc: CanvasDocumentV1): Project {
    const {id, title, createdAt, updatedAt, backgroundMode, stylePreset, storageLocation, version, viewport} = doc;
    return { id, title, createdAt, updatedAt, backgroundMode, stylePreset, storageLocation, revision: version,
        viewport: {x: viewport.x, y: viewport.y, k: viewport.zoom}, ...fromGraph(doc),
        chatSessions: [], activeChatId: null, agentConfig: null, autoTitlePending: false, showImageInfo: false,
        sidePanel: {open: true, width: 280}, agentPanel: {open: false, width: 464} };
}

export function toDocument(project: Project): CanvasDocumentV1 {
    if (needsFullEditor(project)) throw new Error("项目含高级节点或进行中的任务，请使用 ZIP 完整备份");
    const {id, title, createdAt, updatedAt, backgroundMode, stylePreset, storageLocation, revision, viewport} = project;
    const graph = {nodes: project.nodes.map(toNode), edges: toEdges(project)};
    const doc = sanitizeAndValidateDocument({ schemaVersion: 1, id, title, createdAt, updatedAt, backgroundMode, stylePreset,
        storageLocation, version: revision || undefined, viewport: {x: viewport.x, y: viewport.y, zoom: viewport.k}, ...graph });
    if (doc.nodes.length !== graph.nodes.length || doc.edges.length !== graph.edges.length || doc.nodes.some((n, i) => n.data.text !== graph.nodes[i].data.text)) {
        throw new Error("此图无法无损导出为原版 JSON，请使用 ZIP 完整备份");
    }
    return doc;
}

export function checkLimits({nodes, connections}: Graph) {
    if (nodes.length > MAX_CANVAS_NODES) throw new Error("每张画布最多 500 个节点");
    if (connections.length > MAX_CANVAS_EDGES) throw new Error("每张画布最多 2000 条连线");
    const counts = new Map<string, number>();
    for (const edge of connections) {
        if (edge.role !== "prompt" && edge.role !== "continuation") counts.set(edge.toNodeId, (counts.get(edge.toNodeId) || 0) + 1);
    }
    for (const {id, metadata} of nodes) {
        const extra = metadata?.videvo;
        if ((extra?.inlineRefs?.length || 0) + (counts.get(id) || 0) > MAX_NODE_INLINE_REFS) throw new Error("每个节点最多 80 个引用");
        if ((extra?.resultHistory?.length || 0) > MAX_NODE_RESULT_HISTORY) throw new Error("每个节点最多 16 个历史结果");
    }
}

export function orderedRefs(graph: Graph, card: Card) {
    const extra = card.metadata?.videvo;
    const byId = new Map(graph.nodes.map(node => [node.id, node]));
    const entries: {key: string; role: CanvasEdgeRole; card: Card}[] = [];
    for (const edge of toEdges(graph)) {
        const source = byId.get(edge.source);
        if (edge.target === card.id && source && !["prompt", "continuation"].includes(edge.role)) entries.push({key: "edge:" + edge.id, role: edge.role, card: source});
    }
    for (const ref of extra?.inlineRefs || []) {
        entries.push({key: "inline:" + ref.id, role: ref.role, card: { id: ref.id, type: kinds[ref.kind], title: ref.title,
            position: card.position, width: 0, height: 0, metadata: mediaFields(ref.media) }});
    }
    return orderCanvasRefEntries(entries, item => item.key, extra?.refOrder);
}

export function syncReferences(graph: Graph): Graph {
    const edges = toEdges(graph);
    const nodes = graph.nodes.map(node => {
        const m = node.metadata;
        const incoming = edges.filter(edge => edge.target === node.id);
        const firstFrameNodeId = incoming.find(e => e.role === "first_frame")?.source;
        const lastFrameNodeId = incoming.find(e => e.role === "last_frame")?.source;
        const refOrder = pruneNodeRefOrder(m?.videvo?.refOrder, node.id, m?.videvo?.inlineRefs, incoming);
        if (m?.firstFrameNodeId === firstFrameNodeId && m?.lastFrameNodeId === lastFrameNodeId && m?.videvo?.refOrder?.length === refOrder?.length) return node;
        return { ...node, metadata: { ...m, firstFrameNodeId, lastFrameNodeId, videvo: { ...m?.videvo, refOrder } } };
    });
    return {nodes, connections: graph.connections};
}

export function connect(graph: Graph, fromNodeId: string, toNodeId: string, role?: CanvasEdgeRole): Graph {
    const {nodes, connections} = graph;
    const src = nodes.find(n => n.id === fromNodeId), dst = nodes.find(n => n.id === toNodeId);
    if (!src || !dst || dst.type === Kind.Group || dst.type === Kind.Audio || src.type === Kind.Group ||
        (src.type === Kind.Audio && dst.type === Kind.Image) || connections.some(e => e.fromNodeId === fromNodeId && e.toNodeId === toNodeId)) throw new Error("不支持此连接或连线已存在");
    const reachable = new Set([toNodeId]);
    for (const id of reachable) for (const e of connections) if (e.fromNodeId === id) reachable.add(e.toNodeId);
    if (reachable.has(fromNodeId)) throw new Error("不能创建循环连接");
    const edge = {id: nanoid(), fromNodeId, toNodeId, role: role ?? (src.type === Kind.Text ? "prompt" as const : "reference" as const)};
    const next = {nodes, connections: [...connections, edge]};
    checkLimits(next);
    return setRole(next, toNodeId, "edge:" + edge.id, edge.role);
}

export function setRole(graph: Graph, id: string, key: string, role: CanvasEdgeRole): Graph {
    const exclusive = role === "first_frame" || role === "last_frame";
    const replace = (ref: CanvasInlineRef): CanvasInlineRef => {
        if ("inline:" + ref.id === key && role !== "prompt" && role !== "continuation") return {...ref, role};
        return exclusive && ref.role === role ? {...ref, role: "reference"} : ref;
    };
    const nodes = graph.nodes.map(n => {
        const extra = n.metadata?.videvo;
        return n.id !== id || !extra?.inlineRefs ? n : { ...n, metadata: { ...n.metadata, videvo: { ...extra, inlineRefs: extra.inlineRefs.map(replace) } } };
    });
    const connections = graph.connections.map(e => e.toNodeId !== id ? e : { ...e, role: "edge:" + e.id === key ? role : exclusive && e.role === role ? "reference" as const : e.role });
    return syncReferences({nodes, connections});
}

export function reorderRefs(graph: Graph, card: Card, index: number, offset: number): Graph {
    const refs = orderedRefs(graph, card);
    const next = refs.slice();
    if (!next[index] || !next[index + offset]) return graph;
    next.splice(index + offset, 0, ...next.splice(index, 1));
    const prompt = card.metadata?.prompt?.replace(/@(图片?|圖片?|视频|視頻|音频|音頻|image|video|audio)(\d+)/gi, (token, label: string, number: string) => {
        const type = /^(图|圖|image)/i.test(label) ? Kind.Image : /^(视|視|video)/i.test(label) ? Kind.Video : Kind.Audio;
        const ref = refs.filter(item => item.card.type === type)[Number(number) - 1];
        return ref ? "@" + label + (next.filter(item => item.card.type === type).indexOf(ref) + 1) : token;
    });
    const metadata = { ...card.metadata, prompt, videvo: { ...card.metadata?.videvo, refOrder: next.map(r => r.key) } };
    return {nodes:graph.nodes.map(n => n.id === card.id ? {...n, metadata} : n), connections:graph.connections};
}

export function archiveResult(card: Card, except?: string) {
    const data = toNode(card).data;
    const history = (data.resultHistory || []).filter(item => item.id !== except);
    if (!data.media && data.status !== "failed") return history;
    const {media, mediaExpired, thumbnailKey, taskId, error, refundHint, estimatedCost, actualQuota, billingStatus, naturalWidth, naturalHeight, videoDuration, audioDuration, genParams} = data;
    const entry: CanvasNodeResultHistoryEntry = { id: nanoid(), createdAt: Date.now(), status: data.status === "failed" ? "failed" : "succeeded",
        media, mediaExpired, thumbnailKey, taskId, error, refundHint, estimatedCost, actualQuota, billingStatus, naturalWidth, naturalHeight, videoDuration, audioDuration, genParams };
    return [entry, ...history].slice(0, MAX_NODE_RESULT_HISTORY);
}

export function restoreResult(card: Card, entry: CanvasNodeResultHistoryEntry, detach = false): Card {
    const {id, createdAt, ...result} = entry;
    const old = toNode(card);
    const {kind, title, groupId, groupColor, inlineRefs, refOrder, pickStatus, stylePreset} = old.data;
    const replacement = fromNode({...old, data: { kind, title, groupColor, pickStatus, stylePreset, ...result,
        ...(!detach ? {groupId, inlineRefs, refOrder, resultHistory: archiveResult(card, id)} : {}) }});
    if (detach) return { ...replacement, id: nanoid(), position: { x: card.position.x + card.width + 100, y: card.position.y } };
    const metadata: CanvasNodeMetadata = {...card.metadata, ...replacement.metadata};
    return {...card, metadata};
}
