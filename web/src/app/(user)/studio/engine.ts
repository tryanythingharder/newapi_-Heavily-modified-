import localforage from "localforage";
import { createPageHistoryStorage } from "@/components/workflows/page-history-storage";
import { gatewayTokenId } from "@/lib/gateway-models";
import { dataUrlToFile, getDataUrlByteSize } from "@/lib/image-utils";
import { taskMessage } from "@/services/api/gateway-image";
import { storeStudioVideo, studioVideoReference, studioVideoTask } from "@/services/api/gateway-video";
import { createCanvasImageTask, pollCanvasImageTaskStatus, type CanvasImageTask } from "@/services/api/image";
import { create88APIVideoRequestBody, type VideoResponse } from "@/services/api/video";
import { saveImageGenerationLogs, saveVideoGenerationLogs } from "@/services/api/generation-logs";
import { autoSyncImage, blobToDataUrl, imageToDataUrl, uploadImage, type UploadedImage } from "@/services/image-storage";
import type { UploadedFile } from "@/services/file-storage";
import { captureGatewayExecution, defaultConfig, restoreGatewayExecution, useConfigStore, type AiConfig } from "@/stores/use-config-store";
import { captureAccountSession, isAccountSessionCurrent, useUserStore } from "@/stores/use-user-store";
import type { ExecutionContext, StudioInput } from "@/stores/studio-types";
import { studioCapabilities } from "./capabilities";

const imageDriver = localforage.createInstance({ name: "infinite-canvas", storeName: "image_generation_logs" });
const videoDriver = localforage.createInstance({ name: "infinite-canvas", storeName: "video_generation_logs" });
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const done = (status?: string) => ["completed", "complete", "done", "succeeded", "success"].includes((status || "").toLowerCase());
const failed = (status?: string) => ["failed", "fail", "failure", "error", "cancelled", "canceled"].includes((status || "").toLowerCase());
const definite = (message: string) => Object.assign(new Error(message), { definite: true });

function buildConfig(input: StudioInput, ctx: ExecutionContext): AiConfig {
    const state = useConfigStore.getState();
    const { model, channelId, size, quality } = input;
    // 所有可变生成参数来自已确认的快照，避免发单时带入新选中的令牌、系统提示词或多镜头设置。
    const config: AiConfig = {
        ...defaultConfig, model, activeChannelId: channelId, size, quality, count: "1",
        imageModel: model, imageChannelId: channelId, videoModel: model, videoChannelId: channelId,
        videoSeconds: String(input.seconds ?? ""), videoSize: size, vquality: quality, videoGenerateAudio: String(Boolean(input.audio)),
    };
    if (useUserStore.getState().runtimeMode === "embedded") {
        const tokenId = gatewayTokenId(channelId);
        if (!tokenId) throw new Error("请选择当前主站令牌下的模型");
        const restored = restoreGatewayExecution(config, { accountKey: ctx.accountKey, tokenId, channelId, model });
        // 目录暂时不可用时仍允许用原令牌 GET 已受理任务。
        return ctx.remoteId !== undefined ? restored : captureGatewayExecution(restored);
    }
    const channel = state.config.localChannels.find((item) => item.id === channelId && item.models.includes(model));
    if (!channel || channel.protocol !== (input.kind === "image" ? "openai" : "88api")) throw new Error("所选本地渠道或模型不可用，无法按原参数提交");
    return { ...config, localChannels: [channel], baseUrl: channel.baseUrl, apiKey: channel.apiKey };
}

function validate(input: StudioInput) {
    const { kind, model, refs, size, quality, seconds, audio } = input;
    const caps = studioCapabilities(kind, model);
    if (!input.prompt.trim() || !model.trim()) throw new Error("请填写提示词并选择模型");
    if (!caps.sizes.length) throw new Error("该模型能力尚未核实，暂不提交生成");
    if (!caps.sizes.includes(size) || !caps.qualities.includes(quality)) throw new Error("所选尺寸或画质不受当前模型支持");
    if (audio && !caps.audio) throw new Error("当前模型不支持伴音开关");
    if (refs.length > caps.maxRefs) throw new Error("当前模型最多支持 " + caps.maxRefs + " 张参考图");
    if (input.source === "ecommerce" && !refs.length) throw new Error("电商生图缺少商品参考图");
    if (kind === "image") {
        if (refs.some((r) => !["reference", "garment", "model", "background", "product", "detail", "sample"].includes(r.role))) throw new Error("图片参考用途无效");
        return;
    }
    if (!seconds || !caps.seconds.includes(seconds)) throw new Error("当前模型不支持该视频时长");
    const first = refs.filter((r) => r.role === "first_frame").length;
    const last = refs.filter((r) => r.role === "last_frame").length;
    const plain = refs.length - first - last;
    if (first > 1 || last > 1 || (first && !caps.firstFrame) || (last && (!first || !caps.lastFrame))) throw new Error("首尾帧组合无效，尾帧需要唯一首帧");
    if (first && plain && model.toLowerCase() !== "kling-3.0-turbo") throw new Error("当前模型不支持同时使用首尾帧和普通参考图");
    if (plain && /^veo-/i.test(model) && seconds !== 8) throw new Error("Veo 普通参考图模式需要 8 秒");
}

async function preparedRefs(input: StudioInput, check: () => void) {
    let total = 0;
    const result: StudioInput["refs"] = [];
    for (const ref of input.refs) {
        check();
        const source = ref.dataUrl || ref.url || "";
        const dataUrl = !ref.storageKey && source.startsWith("blob:")
            ? await blobToDataUrl(await (await fetch(source)).blob()) : await imageToDataUrl(ref);
        const mime = /^data:(image\/(?:jpeg|png|webp));base64,/.exec(dataUrl)?.[1];
        if (!mime || (ref.type && ref.type !== mime)) throw new Error("参考图已失效或格式不符，请使用 PNG、JPEG 或 WebP");
        if (input.kind === "video" && /^veo-/i.test(input.model) && mime === "image/webp") throw new Error("Veo 仅支持 JPEG 或 PNG 参考图");
        total += getDataUrlByteSize(dataUrl);
        if (total > 24 * 1024 * 1024) throw new Error("参考图总大小超过 24 MB，请压缩后再试");
        const file = dataUrlToFile({ ...ref, dataUrl });
        if (!file.size || file.type !== mime) throw new Error("参考图内容与声明的格式不符");
        const bitmap = await createImageBitmap(file).catch(() => null);
        if (!bitmap) throw new Error("无法解码参考图，请重新选择图片");
        const { width, height } = bitmap;
        bitmap.close();
        if (!(width > 0 && height > 0)) throw new Error("参考图尺寸无效");
        const prepared = input.kind === "video" ? await studioVideoReference(ref, file, check) : { ...ref, dataUrl, storageKey: undefined };
        result.push({ ...prepared, role: ref.role });
    }
    return result;
}

function splitRefs(refs: StudioInput["refs"]) {
    return {
        firstFrame: refs.find((r) => r.role === "first_frame") || null,
        lastFrame: refs.find((r) => r.role === "last_frame") || null,
        references: refs.filter((r) => r.role !== "first_frame" && r.role !== "last_frame"),
        videoReferences: [], audioReferences: [],
    };
}

/** 每个 attempt 由共享账本认领。只有首次提交才需要原素材和模型目录。 */
export async function executeStudio(input: StudioInput, ctx: ExecutionContext): Promise<string> {
    const session = captureAccountSession();
    const active = () => ctx.active() && isAccountSessionCurrent(session) && (session?.accountKey || "local-guest") === ctx.accountKey;
    const check = () => { if (!active()) throw new Error("账号或任务已变化，已停止处理"); };
    const started = Date.now();
    const logId = ctx.attemptId;
    const image = input.kind === "image";
    const resume = ctx.remoteId !== undefined;
    let dispatched = resume;
    let config: AiConfig;
    let task: CanvasImageTask | VideoResponse;
    const beforeSubmit = () => {
        check();
        if (config.gatewayExecution) captureGatewayExecution(config);
        dispatched = true;
    };
    const poll = (id: string) => {
        check();
        if (image) return pollCanvasImageTaskStatus(id, AbortSignal.timeout(60_000), config.gatewayExecution, true);
        return studioVideoTask(config, { id });
    };
    try {
        check();
        if (!resume) validate(input);
        config = buildConfig(input, ctx);
        if (resume) {
            if (!ctx.remoteId?.trim()) throw new Error("续查缺少原任务编号");
            task = await poll(ctx.remoteId);
        } else {
            const refs = await preparedRefs(input, check);
            check();
            if (image) {
                task = await createCanvasImageTask(config, input.prompt, refs, {
                    source: input.source === "ecommerce" ? "ecommerce" : "image-workbench", sourceId: logId, clientTaskId: logId,
                    studio: { beforeSubmit, report: ctx.report },
                });
            } else {
                const media = splitRefs(refs);
                const body = await create88APIVideoRequestBody(config, input.model, input.prompt, media);
                if (/^veo-/i.test(input.model) && media.references.length) body.metadata = { ...body.metadata as object, video_mode: "reference" };
                beforeSubmit();
                task = await studioVideoTask(config, { body });
                check();
                await ctx.report(task.id);
            }
        }
    } catch (error) {
        if (!dispatched) throw definite(taskMessage(error instanceof Error ? error.message : "", "发单前校验失败"));
        throw error;
    }
    const deadline = Date.now() + 8 * 60 * 1000;
    for (;;) {
        check();
        if (config.gatewayExecution) restoreGatewayExecution(config, config.gatewayExecution);
        if (typeof task.progress === "number" && Number.isFinite(task.progress)) ctx.progress(task.progress);
        if (failed(task.status)) {
            const reason = taskMessage(typeof task.error === "string" ? task.error : task.error?.message, "生成失败");
            if ((task as CanvasImageTask).error_detail === "invalid_result") throw new Error(reason);
            throw definite(reason);
        }
        if (done(task.status)) break;
        if (!task.status || Date.now() >= deadline) throw new Error("任务状态待核实，请在任务抽屉继续查询");
        await sleep(image ? 3000 : 5000);
        task = await poll(task.id);
    }
    const now = Date.now();
    const references = input.refs.map((ref) => ref.storageKey ? { ...ref, dataUrl: "", url: undefined } : ref);
    const log = {
        id: logId, createdAt: now, title: (input.source === "ecommerce" ? "电商生图 · " : "创作台 · ") + input.label.slice(0, 24),
        prompt: input.prompt, time: new Date(now).toLocaleString(), model: config.model, source: input.source, batchId: ctx.batchId,
        parentId: input.parentId, targetId: input.targetId, durationMs: now - started, size: input.size, quality: input.quality,
        status: "成功", thumbnails: [], errors: [], categoryIds: [],
    };
    const common = { channelMode: config.channelMode, model: config.model, activeChannelId: input.channelId, size: input.size };
    const taskInfo = { id: task.id, status: task.status, model: config.model, progress: 100, source: input.source, source_id: logId, gatewayExecution: config.gatewayExecution };
    const storage = createPageHistoryStorage(image ? imageDriver : videoDriver, ctx.accountKey, active);
    const token = useUserStore.getState().token;
    const syncId = "studio:" + ctx.accountKey + ":" + logId;
    let stored: UploadedImage | UploadedFile | undefined;
    const save = async () => {
        check();
        if (image) {
            const result = task as CanvasImageTask;
            const url = result.image_urls?.[0] || result.image_url || result.url;
            if (!url) throw new Error("缺少生成图片，请核实原任务");
            stored ??= await autoSyncImage(url, syncId) || await uploadImage(url, { localOnly: true });
            const item = { id: "1", storageKey: stored.storageKey, dataUrl: "", width: stored.width, height: stored.height, bytes: stored.bytes, mimeType: stored.mimeType, durationMs: log.durationMs };
            const record = { ...log, references, successCount: 1, failCount: 0, imageCount: 1, images: [item], task: { ...taskInfo, storageKey: stored.storageKey },
                config: { ...common, imageModel: input.model, imageChannelId: input.channelId, quality: input.quality, count: "1", apiMode: "images", streamImages: "", streamPartialImages: "0", responseFormatB64Json: "", codexCli: "" } };
            check();
            await storage.setItem(logId, record);
            if (active() && token && !config.gatewayExecution) await saveImageGenerationLogs(token, [record]).catch(() => undefined);
            check();
            return "image:" + logId + ":" + item.id;
        }
        stored ??= await storeStudioVideo(config, task as VideoResponse, check, syncId);
        const record = { ...log, ...splitRefs(references), taskCount: 1, task: taskInfo, video: { ...stored, id: task.id, url: stored.storageKey ? "" : stored.url },
            resolution: config.vquality, seconds: config.videoSeconds, audio: input.audio,
            config: { ...common, videoModel: input.model, videoChannelId: input.channelId, vquality: config.vquality, videoSeconds: config.videoSeconds, videoGenerateAudio: config.videoGenerateAudio } };
        check();
        await storage.setItem(logId, record);
        if (active() && token && !config.gatewayExecution) await saveVideoGenerationLogs(token, [record]).catch(() => undefined);
        check();
        return "video:" + logId;
    };
    ctx.retain(save);
    return save();
}
