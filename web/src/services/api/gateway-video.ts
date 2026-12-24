import axios from "axios";
import { downloadRemoteMedia, uploadMediaFile } from "@/services/file-storage";
import type { AiConfig } from "@/stores/use-config-store";
import type { ReferenceImage } from "@/types/image";
import { taskMessage } from "./gateway-image";
import { aiApiUrl, aiHeaders, normalizeVideoResponse, publicHttpUrl, requestSharedFileUrl, uploadReferenceFile, type VideoResponse } from "./video";

function sharedUrl(value?: string) {
    if (!value?.startsWith("https://")) return "";
    const url = publicHttpUrl(value);
    return url && !new URL(url).username && !new URL(url).password ? url : "";
}

/** 临时签名只用于此次请求，不写入日志或跨账号缓存。 */
export async function studioVideoReference(ref: ReferenceImage, file: File, check: () => void): Promise<ReferenceImage> {
    let url = sharedUrl(ref.url) || sharedUrl(ref.dataUrl);
    if (!url) {
        try {
            check();
            const id = ref.storageKey?.startsWith("server:") && !ref.storageKey.startsWith("server:webdav:")
                ? ref.storageKey.slice(7) : await uploadReferenceFile(file);
            check();
            url = sharedUrl(await requestSharedFileUrl(id));
        } catch {
            throw new Error("无法为视频参考图生成公开链接，请检查对象存储配置和素材权限");
        }
    }
    if (!url) throw new Error("视频参考图需要对象存储提供可公开访问的 HTTPS 链接");
    return { id: ref.id, name: ref.name, type: file.type, url, dataUrl: "" };
}

/** 有编号的调用只能 GET，结果解析与入库分开，禁止对创建请求做重试。 */
export async function studioVideoTask(config: AiConfig, request: { id: string } | { body: unknown }): Promise<VideoResponse> {
    const expected = "id" in request ? request.id : undefined;
    const valid = (id: string) => /^[a-zA-Z0-9_-]{1,192}$/.test(id) && !id.startsWith("client_");
    if (expected !== undefined && !valid(expected)) throw new Error("视频任务编号无效，无法续查");
    const headers = aiHeaders(config);
    const options = { headers, timeout: 60_000, validateStatus: () => true };
    const response = "body" in request
        ? await axios.post(aiApiUrl(config, "/videos"), request.body, options)
        : await axios.get(aiApiUrl(config, "/videos/" + encodeURIComponent(request.id)), { ...options, headers: { ...headers, "Cache-Control": "no-cache" } });
    const payload = response.data;
    if (response.status < 200 || response.status >= 300 || (typeof payload?.code === "number" && payload.code !== 0)) {
        const error = new Error(taskMessage(payload?.error?.message || payload?.msg, "视频请求失败（" + response.status + "）"));
        if (expected === undefined && [400, 401, 403, 413, 415, 422].includes(response.status)) throw Object.assign(error, { definite: true });
        throw error;
    }
    const raw = payload?.code === 0 ? payload.data : payload;
    const task = normalizeVideoResponse(raw);
    if (!valid(task.id) || (expected && task.id !== expected) || (raw?.task_id && raw.task_id !== task.id)) {
        throw new Error("未收到匹配的视频任务编号，请核实生成结果");
    }
    return task;
}

export async function storeStudioVideo(config: AiConfig, task: VideoResponse, check: () => void, syncId: string) {
    const url = task.video_url || task.url || "";
    let blob: Blob;
    if (!url || /\/videos\/[^/?]+\/content(?:[?#]|$)/.test(url)) {
        const endpoint = aiApiUrl(config, "/videos/" + encodeURIComponent(task.id) + "/content");
        const response = await fetch(endpoint, { headers: aiHeaders(config), signal: AbortSignal.timeout(120_000) });
        if (!response.ok) throw new Error("成片下载失败，请稍后重存原结果");
        blob = await response.blob();
    } else {
        if (!/^https?:\/\//.test(url)) throw new Error("视频结果地址无效，请核实原任务");
        blob = await downloadRemoteMedia(url);
    }
    check();
    if (!blob.size || (blob.type && !/^(video\/|application\/octet-stream)/i.test(blob.type))) throw new Error("未收到有效的视频文件，请稍后重存原结果");
    return uploadMediaFile(blob.type.startsWith("video/") ? blob : new Blob([blob], { type: "video/mp4" }), "generated-video", syncId);
}
