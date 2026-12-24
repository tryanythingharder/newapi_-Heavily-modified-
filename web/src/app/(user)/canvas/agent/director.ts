import { nanoid } from "nanoid";
import { CanvasNodeType as Kind, type CanvasNodeData as Node, type CanvasConnection as Edge, type CanvasNodeMetadata as Metadata, type CanvasGenerationMode as Mode, type Position } from "../types";

export const MAX_GENERATIONS = 12;
export type Graph = { nodes: Node[]; connections: Edge[] };
export type DirectorDraft = Graph & { base: Graph; deleteNodes: string[]; deleteEdges: string[]; targetId?: string };
type Version = Pick<Metadata, "content" | "storageKey" | "bytes" | "mimeType" | "naturalWidth" | "naturalHeight" | "model" | "prompt" | "seconds" | "size" | "quality" | "vquality" | "references"> & { id: string; createdAt: number };
export type DirectorMeta = Metadata & {
    shotOrder?: number;
    directorSources?: string[];
    directorPick?: "pending" | "selected";
    directorVersions?: Version[];
    directorCurrent?: string;
    directorPrevious?: Version;
};
export function meta(node: Node): DirectorMeta { return node.metadata || {}; }
export function mediaKind(node: Node) {
    if (node.type === Kind.Panorama) return Kind.Image;
    if (node.type === Kind.Image || node.type === Kind.Audio || node.type === Kind.Video) return node.type;
}
export function changedNodes(draft: DirectorDraft) {
    const original = new Map(draft.base.nodes.map(n => [n.id, n]));
    return draft.nodes.filter(n => original.get(n.id) !== n);
}
export function createDraft(base: Graph, targetId?: string): DirectorDraft {
    return { ...base, base, deleteNodes: [], deleteEdges: [], targetId };
}
export function editDraft(draft: DirectorDraft, id: string, patch: { title?: string; prompt?: string; seconds?: string }) {
    return { ...draft, nodes: draft.nodes.map(n => {
        if (n.id !== id) return n;
        const { title, ...settings } = patch;
        const metadata = { ...n.metadata, ...settings };
        if (n.type === Kind.Text && patch.prompt !== undefined) metadata.content = patch.prompt;
        return { ...n, title: title ?? n.title, metadata };
    }) };
}

function ordinal(value: string) {
    if (/^\d+$/.test(value)) return Number(value);
    const digits = "零一二三四五六七八九";
    if (value.startsWith("十")) return 10 + (value.length === 1 ? 0 : digits.indexOf(value[1]));
    return digits.indexOf(value);
}
const shotPattern = /(?:第\s*([0-9一二三四五六七八九十]+)\s*(?:个)?(?:分镜|镜头|镜)|(?:镜头|分镜|shot)\s*#?\s*([0-9一二三四五六七八九十]+))/i;
export function shotOrder(node: Node) {
    const matched = node.title.match(shotPattern);
    return meta(node).shotOrder ?? (matched ? ordinal(matched[1] || matched[2]) : undefined);
}
export function shotTarget(text: string, nodes: Node[]) {
    const matched = text.match(shotPattern);
    if (!matched || !/(?:改|调|重做|重绘|重试|重生|重跑|替换|换成|重拍|重出|重新生成)/.test(text)) return;
    const order = ordinal(matched[1] || matched[2]);
    const numbered = nodes.filter(n => !n.metadata?.batchRootId && shotOrder(n) === order);
    const kind = /视频|动效/.test(text) ? Kind.Video : /对白|语音|配音/.test(text) ? Kind.Audio : /文案|文字|脚本/.test(text) ? Kind.Text : Kind.Image;
    const candidates = numbered.filter(n => n.type === kind);
    const ordered = nodes.filter(n => n.type === kind && !n.metadata?.batchRootId && n.metadata?.prompt);
    const target = candidates.length === 1 ? candidates[0] : !candidates.length && numbered.length === 1 ? numbered[0]
        : !numbered.length && !nodes.some(n => shotOrder(n)) ? ordered[order - 1] : undefined;
    if (!target) throw new Error("镜头编号不存在或有多个候选，请选择具体镜头后编辑");
    return target.id;
}

/** 离线模板只编排节点与真实连线，不请求模型。 */
export function storyboard(base: Graph, brief: string, count: number, references: string[], center: Position, withVideo: boolean) {
    const draft = createDraft(base, shotTarget(brief, base.nodes));
    if (draft.targetId) {
        const target = base.nodes.find(n => n.id === draft.targetId)!;
        const suggestion = brief.replace(shotPattern, "").replace(/^(?:请|只|把|将|修改|改成|改为|改|为|成|调整|换成|[\s，：,：])+/u, "");
        return editDraft(draft, target.id, { prompt: [target.metadata?.prompt || target.metadata?.content, suggestion].filter(Boolean).join("\n") });
    }
    if (!Number.isInteger(count) || count < 1 || count > MAX_GENERATIONS) throw new Error("每轮可编排 1–12 镜");
    const refs = references.map(id => base.nodes.find(n => n.id === id));
    if (refs.some(n => !n)) throw new Error("所选素材已不存在");
    const left = base.nodes.reduce((max, n) => Math.max(max, n.position.x + n.width + 100), center.x - 180);
    const top = center.y - 145;
    draft.nodes = [...base.nodes];
    draft.connections = [...base.connections];
    function add(type: Kind, title: string, x: number, y: number, metadata: DirectorMeta, sources: string[]) {
        const id = nanoid();
        draft.nodes.push({ id, type, title, width: 360, height: type === Kind.Text ? 290 : 270, position: { x, y }, metadata: { ...metadata, directorSources: sources } });
        for (const fromNodeId of sources) draft.connections.push({ id: nanoid(), fromNodeId, toNodeId: id });
        return id;
    }
    const script = add(Kind.Text, "制作稿", left, top, { content: brief, prompt: brief, status: "success" }, references);
    const lines = brief.split(/[\n。；]+/).map(s => s.trim()).filter(Boolean);
    const start = base.nodes.reduce((m,n) => Math.max(m, shotOrder(n) || 0), 0);
    for (let i = 0; i < count; i++) {
        const order = start + i + 1;
        const shot = "第" + order + "镜";
        const framing = !i ? "远景，交代环境和主体" : i === count - 1 ? "特写，定格关键细节" : "中景，跟随主体动作";
        const prompt = (lines.length >= count ? lines[i] : brief) + "。" + framing;
        const y = top + i * 390;
        const image = add(Kind.Image, shot + " · 画面", left + 475, y, { shotOrder: order, prompt, status: "idle", count: 1, excludeUpstreamText: true }, [script, ...refs.filter(n => n && (mediaKind(n) === Kind.Image || n.type === Kind.Text)).map(n => n!.id)]);
        if (withVideo) add(Kind.Video, shot + " · 视频", left + 950, y, { shotOrder: order, prompt: prompt + "，从参考画面自然推进", status: "idle" }, [image, ...refs.filter(n => n && (n.type === Kind.Video || n.type === Kind.Audio)).map(n => n!.id)]);
    }
    return draft;
}

export function deletionImpact(graph: Graph, nodeIds: string[], edgeIds: string[]) {
    const removed = new Set(nodeIds);
    for (const node of graph.nodes) if (removed.has(node.id)) node.metadata?.batchChildIds?.forEach(id => removed.add(id));
    for (const node of graph.nodes) if (node.metadata?.isBatchRoot && node.metadata.batchChildIds?.every(id => removed.has(id))) removed.add(node.id);
    return { nodes: graph.nodes.filter(n => removed.has(n.id)), connections: graph.connections.filter(e => edgeIds.includes(e.id) || removed.has(e.fromNodeId) || removed.has(e.toNodeId)) };
}

/** 只合并草稿触及的节点，避免覆盖等待期间已完成的其他任务。 */
export function applyDraft(draft: DirectorDraft, live: Graph): Graph {
    const originals = new Map(draft.base.nodes.map(n => [n.id, n]));
    const current = new Map(live.nodes.map(n => [n.id,n]));
    const changed = changedNodes(draft);
    const addedEdges = draft.connections.filter(e => !draft.base.connections.includes(e));
    const updated = new Map(changed.map(n => [n.id, n]));
    if (draft.targetId && (changed.some(n => n.id !== draft.targetId) || addedEdges.length)) throw new Error("局部修改只能影响目标镜头");
    for (const n of changed) {
        if (current.get(n.id) !== originals.get(n.id) || ["loading", "stopping"].includes(n.metadata?.status || "")) throw new Error("目标已变化或正在生成，请重新编排");
        if (!n.title.trim() || (mediaKind(n) && !n.metadata?.prompt?.trim() && !n.metadata?.content)) throw new Error("请填写标题和生成提示词");
    }
    const nodes = [...live.nodes.map(n => updated.get(n.id) || n), ...changed.filter(n => !originals.has(n.id))];
    for (const e of addedEdges) if (![e.fromNodeId,e.toNodeId].every(id => nodes.some(n => n.id === id))) throw new Error("引用节点已删除，请重新编排");
    return { nodes, connections: [...live.connections, ...addedEdges] };
}

export function dependencyInputs(graph: Graph, node: Node, kind: Mode, prompt: string) {
    const data = meta(node);
    const byId = new Map(graph.nodes.map(n => [n.id, n]));
    const incoming = (id: string) => graph.connections.filter(e => e.toNodeId === id).map(e => e.fromNodeId);
    const config = graph.connections.find(e => e.fromNodeId === node.id && byId.get(e.toNodeId)?.type === Kind.Config);
    const peers = config ? incoming(config.toNodeId).filter(id => id !== node.id) : [];
    const inputIds = (peers.length ? peers : incoming(node.id)).filter(id => id !== data.batchRootId && byId.get(id)?.type !== Kind.Config);
    const required = [...(data.directorSources || []), data.firstFrameNodeId, data.lastFrameNodeId, data.referenceAudioNodeId, data.mimoVoiceCloneAudioNodeId,
        ...(data.klingImageNodeIds || []), ...(data.klingMultiPrompt || []).map(item => item.textNodeId), ...(data.klingElementList || []).flatMap(item => item.nodeIds || []),
        ...Array.from(prompt.matchAll(/@\[node:([^\]]+)\]/g), m => m[1])];
    for (const id of required) if (id && !inputIds.includes(id)) throw new Error("引用已断开或不存在，请重新连接 " + id);
    const inputs = inputIds.map(id => {
        const source = byId.get(id);
        if (!source || id === node.id) throw new Error("引用节点不存在或形成自引用");
        const m = meta(source);
        const content = m.content || (source.type === Kind.Text ? m.prompt : undefined);
        if (!content?.trim() || (m.status && m.status !== "success" && (source.type !== Kind.Text || m.status !== "idle"))) throw new Error(source.title + " 尚未就绪");
        if (m.directorPick === "pending" || (m.isBatchRoot && m.directorPick !== "selected")) throw new Error("请先选定「" + source.title + "」的结果");
        if (m.isBatchRoot && (!m.batchChildIds?.includes(m.primaryImageId || "") || byId.get(m.primaryImageId || "")?.metadata?.content !== content)) throw new Error("候选结果已变化，请重新选定");
        if ((id === data.firstFrameNodeId || id === data.lastFrameNodeId || data.klingImageNodeIds?.includes(id)) && mediaKind(source) !== Kind.Image) throw new Error("帧引用需要真实图片");
        if ((id === data.referenceAudioNodeId || id === data.mimoVoiceCloneAudioNodeId) && source.type !== Kind.Audio) throw new Error("声音引用需要真实音频");
        if (kind === "image" && (source.type === Kind.Video || source.type === Kind.Audio)) throw new Error("图片生成不支持视频或音频引用");
        return source;
    });
    for (const match of prompt.matchAll(/(?:图片|参考图|图像|视频|音频)\s*(\d+)/g)) {
        const type = match[0].startsWith("视频") ? Kind.Video : match[0].startsWith("音频") ? Kind.Audio : Kind.Image;
        if (Number(match[1]) > inputs.filter(n => mediaKind(n) === type).length) throw new Error("缺少真实引用「" + match[0] + "」");
    }
    return inputs;
}

export function beforeGeneration(node: Node): DirectorMeta {
    const m = meta(node);
    if (!mediaKind(node) || !m.content || (m.status && m.status !== "success")) return m;
    return { ...m, directorPrevious: version(m, m.directorCurrent || nanoid()) };
}
function version(m: Metadata, id: string): Version {
    const { content, storageKey, bytes, mimeType, naturalWidth, naturalHeight, model, prompt, seconds, size, quality, vquality, references } = m;
    return { id, createdAt: m.startedAt || Date.now(), content, storageKey, bytes, mimeType, naturalWidth, naturalHeight, model, prompt, seconds, size, quality, vquality, references };
}
export function recordResult(metadata: DirectorMeta, id: string): DirectorMeta {
    if (metadata.status !== "success" || !metadata.content || !id || metadata.directorCurrent === id || metadata.isBatchRoot) return metadata;
    const versions = [...(metadata.directorVersions || [])];
    const previous = metadata.directorPrevious;
    if (previous && !versions.some(v => v.id === previous.id)) versions.push(previous);
    if (!versions.some(v => v.id === id)) versions.push(version(metadata, id));
    return { ...metadata, directorPrevious: undefined, directorCurrent: id, directorVersions: versions.slice(-16), directorPick: metadata.directorSources ? "pending" : undefined };
}
export function restoreVersion(node: Node, id: string, separate: boolean): Node {
    const m = meta(node);
    const selected = m.directorVersions?.find(v => v.id === id) || (m.directorPrevious?.id === id ? m.directorPrevious : undefined);
    if (!selected?.content || m.status === "loading" || m.status === "stopping") throw new Error("版本不可用或任务仍在运行");
    const { id: versionId, createdAt, ...result } = selected;
    const metadata: DirectorMeta = { ...(separate ? {} : m), ...result, status: "success", startedAt: createdAt, errorDetails: undefined, taskPollFailure: undefined,
        directorPrevious: undefined, directorCurrent: versionId, directorPick: "selected", directorVersions: separate ? [selected] : m.directorVersions || [selected],
        clientTaskId: undefined, remoteTaskId: undefined, generationRunId: undefined, imageTaskId: undefined, videoTaskId: undefined, videoTaskVideoId: undefined, videoTaskTranslation: undefined, audioTaskId: undefined, taskBackend: undefined };
    return separate ? { ...node, id: nanoid(), title: node.title + " · 副本", position: { x: node.position.x + node.width + 80, y: node.position.y }, metadata } : { ...node, metadata };
}
