import type { ReferenceImage } from "@/types/image";
import type { StudioCapabilities } from "./capabilities";
import type { MediaKind, StudioItem } from "./store";

export type Ref = ReferenceImage & { role: string; workId?: string; missing?: boolean; bytes?: number };
export type Draft = { prompt: string; refs: Ref[]; firstFrameAt?: number; size: string; quality: string; count: number; seconds: number; audio: boolean };
export type DraftMap = Record<MediaKind, Draft>;
export const emptyDraft = (kind: MediaKind): Draft => ({ prompt: "", refs: [], size: kind === "image" ? "1:1" : "16:9", quality: kind === "image" ? "auto" : "720", count: 1, seconds: 5, audio: false });
export const emptyDrafts = (): DraftMap => ({ image: emptyDraft("image"), video: emptyDraft("video") });

export type SavedRef = Omit<Ref, "dataUrl" | "missing">;
export type SavedDrafts = Record<MediaKind, Omit<Draft, "refs"> & { refs: SavedRef[] }>;
export function storageSafe(url?: string) { return url && !url.startsWith("blob:") && !url.startsWith("data:") ? url : undefined; }
// 保存时去掉体积大的 dataUrl 与临时 blob，只留下可再次解析的作品或本地素材键。
export function safeRefs(refs: Ref[]): SavedRef[] {
    return refs.map(({ dataUrl: _data, url, missing: _missing, ...small }) => ({ ...small, url: small.workId || small.storageKey ? undefined : storageSafe(url) }));
}

export type StoredDrafts = { state: "empty" } | { state: "saved"; drafts: DraftMap } | { state: "invalid" };

function record(value: unknown): value is Record<string, unknown> {
    return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function storedDraft(kind: MediaKind, value: unknown): Draft | null {
    if (!record(value) || typeof value.prompt !== "string" || !Array.isArray(value.refs)) return null;
    const refs: Ref[] = [];
    for (const item of value.refs) {
        if (!record(item) || typeof item.id !== "string" || typeof item.role !== "string") return null;
        refs.push(item as unknown as Ref);
    }
    const base = emptyDraft(kind);
    return {
        ...base,
        prompt: value.prompt,
        refs,
        ...(typeof value.firstFrameAt === "number" && Number.isFinite(value.firstFrameAt) ? { firstFrameAt: value.firstFrameAt } : {}),
        ...(typeof value.size === "string" ? { size: value.size } : {}),
        ...(typeof value.quality === "string" ? { quality: value.quality } : {}),
        ...(typeof value.count === "number" && Number.isFinite(value.count) ? { count: value.count } : {}),
        ...(typeof value.seconds === "number" && Number.isFinite(value.seconds) ? { seconds: value.seconds } : {}),
        ...(typeof value.audio === "boolean" ? { audio: value.audio } : {}),
    };
}

// 读取结果决定能否自动保存：没有旧记录才算新草稿，损坏或残缺的旧记录必须原样保留。
export function parseStoredDrafts(saved: unknown): StoredDrafts {
    if (saved === null || saved === undefined) return { state: "empty" };
    if (!record(saved)) return { state: "invalid" };
    const image = storedDraft("image", saved.image);
    const video = storedDraft("video", saved.video);
    if (!image || !video) return { state: "invalid" };
    return { state: "saved", drafts: { image, video } };
}

export function withWork(old: Draft, work: StudioItem, mode: MediaKind, selectedAt?: number): Draft {
    const prompt = old.prompt || work.prompt || "";
    if (work.kind === "video") return { ...old, prompt, seconds: Number(work.seconds) || old.seconds, quality: work.resolution || work.quality || old.quality, size: work.size || old.size };
    const first = mode === "video";
    const ref: Ref = { id: work.id, name: first ? "作品首帧" : "带入作品", type: work.mimeType || "image/png", dataUrl: work.url, storageKey: work.storageKey, workId: work.id, role: first ? "first_frame" : "reference" };
    // 切换模型或超过张数时由编辑器提示用户选择，不能静默移除其他参考图。
    return { ...old, prompt, ...(first && selectedAt !== undefined ? { firstFrameAt: selectedAt } : {}), refs: [ref, ...old.refs.filter((r) => first ? r.role !== "first_frame" : r.id !== work.id)] };
}

// 旧作品可能在首帧之后才从本地读完，按生成时间排序，不按加载先后抢占预览。
export function preferredPreview(newest: Pick<StudioItem, "id" | "createdAt"> | undefined, frameAt?: number) {
    if (frameAt !== undefined && (!newest || newest.createdAt <= frameAt)) return "frame";
    return newest?.id ?? "examples";
}

export function frameProblem(draft: Draft, caps: StudioCapabilities, model: string) {
    const first = draft.refs.filter((item) => item.role === "first_frame").length;
    const last = draft.refs.filter((item) => item.role === "last_frame").length;
    const plain = draft.refs.length - first - last;
    if (first && !caps.firstFrame) return "当前模型不支持首帧，请换模型或将图片改为普通参考图";
    if (last && !caps.lastFrame) return "当前模型不支持尾帧，请换模型或更改图片用途";
    if (first > 1 || last > 1) return "首帧和尾帧各限一张";
    if (last && !first) return "请先添加首帧，再使用尾帧";
    if (first && plain && model.toLowerCase() !== "kling-3.0-turbo") return "该模型不能混用首尾帧与普通参考图";
    if (plain && /^veo-/i.test(model) && draft.seconds !== 8) return "Veo 普通参考图模式需要 8 秒";
    return "";
}
