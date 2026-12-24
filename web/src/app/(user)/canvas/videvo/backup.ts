import { nanoid } from "nanoid";
import { z } from "zod";
import { createZip, readZip } from "@/lib/zip";
import type { CanvasExportAsset, CanvasExportFile } from "../export-types";
import { CanvasNodeType } from "../types";
import { checkLimits, fromDocument, toDocument, type Project } from "./graph";
import { canvasBackgroundModeSchema, canvasEdgeRoleSchema, canvasNodeDataSchema, canvasStylePresetSchema, canvasViewportSchema,
    isAllowedPersistedUrl, MAX_CANVAS_EDGES, MAX_CANVAS_NODES, parseDocumentBackup, serializeDocumentBackup } from "./schema";

const id = z.string().min(1);
const metadata = z.object({
    storageKey: id.optional(), content: z.string().optional(),
    videvo: canvasNodeDataSchema.omit({ kind: true, title: true }).optional(),
}).passthrough();
const projectSchema = z.object({
    id, title: z.string(), viewport: canvasViewportSchema.omit({zoom:true}).extend({k:z.number().positive().finite()}),
    backgroundMode: canvasBackgroundModeSchema, stylePreset: canvasStylePresetSchema.optional(),
    nodes: z.array(z.object({id, type: z.nativeEnum(CanvasNodeType), title: z.string(), position: canvasViewportSchema.omit({zoom:true}),
        width: z.number().positive().finite(), height: z.number().positive().finite(), metadata: metadata.optional()}).passthrough()).max(MAX_CANVAS_NODES),
    connections: z.array(z.object({id, fromNodeId: id, toNodeId: id, role: canvasEdgeRoleSchema.optional()}).passthrough()).max(MAX_CANVAS_EDGES),
    chatSessions: z.array(z.object({id, messages: z.array(z.unknown())}).passthrough()).optional(),
}).passthrough();
const zipSchema = z.object({app: z.literal("infinite-canvas"), version: z.literal(3), projects: z.array(z.object({
    project: projectSchema, files: z.array(z.object({storageKey:id, path:id, mimeType:z.string(), bytes:z.number().int().nonnegative()})),
})).min(1)});

// 兼顾宿主媒体、助手附件、原版内联引用和历史。只改结构化媒体字段，不替换文本中碰巧相同的字符串。
function mediaKeys(project: Project) {
    const keys = new Map<string, {object: Record<string, unknown>; field: string}[]>();
    function visit(value: unknown) {
        if (!value || typeof value !== "object") return;
        const object = value as Record<string, unknown>;
        for (const field of ["storageKey", "thumbnailKey", ...(object.source === "local-blob" ? ["blobId"] : [])]) {
            const key = object[field];
            if (typeof key !== "string" || !key) continue;
            if (!keys.has(key)) keys.set(key, []);
            keys.get(key)!.push({object, field});
        }
        Object.values(value).forEach(visit);
    }
    visit(project);
    return keys;
}

function unresolved(project: Project) {
    let count = 0;
    for (const {metadata: m} of project.nodes) {
        const data = m?.videvo;
        for (const item of [data, ...data?.inlineRefs || [], ...data?.resultHistory || []]) {
            if (item?.media?.source === "task-artifact" && !item.media.cachedUrl || item && "mediaExpired" in item && item.mediaExpired) count++;
        }
    }
    return count;
}

export function createJsonBackup(project: Project) {
    checkLimits(project);
    const doc = toDocument(project);
    const blob = new Blob([serializeDocumentBackup(doc)], {type:"application/json;charset=utf-8"});
    return {blob, missing: mediaKeys(fromDocument(doc)).size + unresolved(project)};
}

export async function createZipBackup(projects: Project[], load: (key:string) => Promise<Blob | null>) {
    const entries: {name:string; data:BlobPart}[] = [];
    const data: CanvasExportFile = {app:"infinite-canvas", version:3, exportedAt:new Date().toISOString(), projects:[]};
    let missing = 0;
    for (const project of projects) {
        checkLimits(project);
        const files: CanvasExportAsset[] = [];
        missing += unresolved(project);
        for (const storageKey of mediaKeys(project).keys()) {
            const blob = await load(storageKey);
            if (!blob) { missing++; continue; }
            const path = `projects/${data.projects.length}/files/${files.length}`;
            files.push({storageKey, path, mimeType:blob.type || "application/octet-stream", bytes:blob.size});
            entries.push({name:path, data:blob});
        }
        data.projects.push({project, files});
    }
    const blob = await createZip([{name:"projects.json",data:JSON.stringify(data)}, ...entries]);
    return {blob, missing};
}

export async function readCanvasBackup(file: Blob, save: (key: string, data: Blob) => Promise<string>) {
    const signature = new Uint8Array(await file.slice(0, 2).arrayBuffer());
    const zip = signature[0] === 80 && signature[1] === 75 ? await readZip(file) : undefined;
    const json = zip?.get("projects.json") ?? (!zip ? file : undefined);
    if (!json) throw new Error("备份缺少 projects.json");
    const raw = await json.text();
    const projects: {project: Project; files: CanvasExportAsset[]}[] = zip
        ? zipSchema.parse(JSON.parse(raw)).projects as {project: Project; files: CanvasExportAsset[]}[]
        : [{project: fromDocument(parseDocumentBackup(raw)), files: []}];
    // 整包检查通过后再开始写入，不让后一份损坏的画布造成前一份提前导入。
    for (const {project} of projects) {
        checkLimits(project);
        const ids = new Set(project.nodes.map(n => n.id));
        if (ids.size !== project.nodes.length || new Set(project.connections.map(e => e.id)).size !== project.connections.length ||
            project.connections.some(e => !ids.has(e.fromNodeId) || !ids.has(e.toNodeId) || e.fromNodeId === e.toNodeId)) throw new Error("节点或连线无效");
        for (const {metadata: m, type} of project.nodes) {
            if (!m) continue;
            if ([CanvasNodeType.Image, CanvasNodeType.Audio, CanvasNodeType.Video, CanvasNodeType.Panorama].includes(type) && m.content &&
                !isAllowedPersistedUrl(m.content) && !/^(blob:|data:(image|audio|video)\/)/i.test(m.content)) throw new Error("媒体地址无效");
            if (m.status === "loading" || m.status === "stopping") m.status = "stopped";
            delete m.clientTaskId;
            delete m.generationRunId;
            delete m.remoteTaskId;
            delete m.taskBackend;
        }
        delete project.revision;
        delete project.pendingAgentRequest;
        project.chatSessions = (project.chatSessions || []).map(s => ({...s, codexThreadId:undefined, codexServiceId:undefined}));
        project.id = nanoid();
        project.createdAt = project.updatedAt = new Date().toISOString();
    }
    let missing = 0;
    for (const {project, files} of projects) {
        missing += unresolved(project);
        const byKey = new Map(files.map(f => [f.storageKey, f]));
        for (const [key, refs] of mediaKeys(project)) {
            const item = byKey.get(key);
            const data = item && zip?.get(item.path);
            const image = key.startsWith("image:") || item?.mimeType.startsWith("image/") || refs.some(r => r.field === "thumbnailKey" || String(r.object.mimeType).startsWith("image/"));
            const next = (image ? "image:" : "media:") + nanoid();
            let url: string | undefined;
            if (item && data && data.size === item.bytes) url = await save(next, data.slice(0, data.size, item.mimeType));
            else missing++;
            for (const {object, field} of refs) {
                object[field] = next;
                if (field !== "storageKey") continue;
                for (const k of ["content", "url", "dataUrl"]) {
                    if (typeof object[k] === "string" && (url || object[k].startsWith("blob:"))) object[k] = url;
                }
            }
        }
    }
    return {projects: projects.map(item => item.project), missing};
}
