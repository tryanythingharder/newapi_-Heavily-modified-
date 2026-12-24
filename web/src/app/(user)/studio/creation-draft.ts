import { getDataUrlByteSize, dataUrlToFile } from "@/lib/image-utils";
import { verifiedImage } from "@/lib/studio-download";
import { imageToDataUrl } from "@/services/image-storage";
import { studioCapabilities } from "./capabilities";
import { frameProblem, type Draft, type Ref } from "./draft-media";
import type { MediaKind, StudioItem } from "./store";

export const maxBytes = 24 * 1024 * 1024;
export const tooLarge = "参考图合计不能超过 24 MB，请压缩或移除部分图片";
export const roleName: Record<string, string> = { first_frame: "首帧", last_frame: "尾帧", reference: "参考图" };
export function formatProblem(type: string, model: string) {
    if (!["image/png", "image/jpeg", "image/webp"].includes(type)) return "请使用 PNG、JPEG 或 WebP 图片";
    return /^veo-/i.test(model) && type === "image/webp" ? "Veo 只支持 JPEG 或 PNG 图片" : "";
}

// Measure and decode the actual media before changing the draft or showing a paid review.
export async function checkImages(refs: Ref[], active: () => boolean): Promise<Ref[]> {
    let total = 0;
    const images: Ref[] = [];
    for (const ref of refs) {
        if (!active()) throw new Error("所选素材已变化");
        const source = ref.dataUrl || ref.url || "";
        const original = !ref.storageKey && source.startsWith("blob:") ? await (await fetch(source)).blob() : null;
        const dataUrl = original ? "" : await imageToDataUrl(ref).catch(() => "");
        const type = original?.type || /^data:(image\/[^;]+);base64,/.exec(dataUrl)?.[1] || "";
        const bytes = original?.size ?? getDataUrlByteSize(dataUrl);
        total += bytes;
        if (total > maxBytes) throw new Error(tooLarge);
        if (!bytes || formatProblem(type, "") || (ref.type && type !== ref.type)) throw new Error("原图不可用或格式有误，请重新选择 PNG、JPEG 或 WebP 图片");
        const verified = await verifiedImage(original || dataUrlToFile({ ...ref, dataUrl })).catch(() => null);
        if (!verified || verified.data.type !== type || !active()) throw new Error("无法读取原图，请重新选择图片");
        images.push({ ...ref, type, bytes });
    }
    return images;
}

export function mediaProblem(draft: Draft, kind: MediaKind, model: string) {
    const caps = studioCapabilities(kind, model);
    if (!caps.sizes.length) return "模型能力尚未核实，请选择可用模型";
    if (draft.refs.length > caps.maxRefs) return "当前模型最多支持 " + caps.maxRefs + " 张图，请移除多余图片或切换模型";
    if (draft.refs.reduce((n, ref) => n + (ref.bytes || 0), 0) > maxBytes) return tooLarge;
    for (const ref of draft.refs) {
        if (ref.missing || !(ref.dataUrl || ref.url)) return "参考图暂不可用，请重新添加或移除";
        if (ref.type && formatProblem(ref.type, model)) return formatProblem(ref.type, model);
        if (!Object.hasOwn(roleName, ref.role) || (kind === "image" && ref.role !== "reference")) return "请重新选择图片用途";
    }
    return kind === "video" ? frameProblem(draft, caps, model) : "";
}

export function compatibleParams(draft: Draft, kind: MediaKind, model: string) {
    const c = studioCapabilities(kind, model);
    const change: Partial<Draft> = {};
    const labels: string[] = [];
    if (c.sizes.length && !c.sizes.includes(draft.size)) {
        change.size = c.sizes[0]; labels.push("画幅改为 " + change.size);
    }
    if (c.qualities.length && !c.qualities.includes(draft.quality)) {
        change.quality = c.qualities.includes("720") ? "720" : c.qualities[0]; labels.push("画质改为 " + change.quality);
    }
    if (kind === "image" && ![1, 2, 3, 4].includes(draft.count)) {
        change.count = 1; labels.push("数量改为 1 张");
    }
    if (kind === "video" && c.seconds.length) {
        const plain = /^veo-/i.test(model) && draft.refs.some(ref => ref.role === "reference");
        if (plain && draft.seconds !== 8 || !c.seconds.includes(draft.seconds)) {
            change.seconds = plain ? 8 : c.seconds.includes(5) ? 5 : c.seconds[0]; labels.push("时长改为 " + change.seconds + " 秒");
        }
        if (draft.audio && !c.audio) { change.audio = false; labels.push("关闭伴音"); }
    }
    return { draft: { ...draft, ...change }, labels };
}

export function imageProposal(draft: Draft, kind: MediaKind, model: string, images: Ref[], role: string, index?: number) {
    const frame = role === "reference" ? -1 : draft.refs.findIndex(ref => ref.role === role);
    const replace = index ?? frame;
    const refs = draft.refs.filter((_, i) => i !== replace);
    refs.splice(replace < 0 ? refs.length : replace, 0, ...images.map(ref => ({ ...ref, role })));
    const next = compatibleParams({ ...draft, refs }, kind, model);
    if (frame >= 0 && index === undefined) next.labels.unshift("替换已有" + roleName[role]);
    if (role === "first_frame") next.draft.firstFrameAt = Date.now();
    else if (!refs.some(ref => ref.role === "first_frame")) next.draft.firstFrameAt = undefined;
    return { ...next, error: mediaProblem(next.draft, kind, model) };
}

export function reusableSettings(draft: Draft, work: StudioItem, model: string) {
    const c = studioCapabilities(work.kind, model);
    const change: Partial<Draft> = {};
    const labels: string[] = [];
    const quality = work.resolution || work.quality;
    if (work.size && c.sizes.includes(work.size)) { change.size = work.size; labels.push("画幅 " + work.size); }
    if (quality && c.qualities.includes(quality)) { change.quality = quality; labels.push("画质 " + quality); }
    if (work.seconds && c.seconds.includes(Number(work.seconds))) { change.seconds = Number(work.seconds); labels.push(change.seconds + " 秒"); }
    return { draft: { ...draft, ...change }, labels };
}
