import { gatewayRelayBasePath, gatewayRelayHeaders, restoreGatewayExecution, useConfigStore, type GatewayExecutionContext } from "@/stores/use-config-store";
import type { CanvasImageTask } from "./image";

export function isGatewayImageTaskId(id: string) {
    return /^imgtask_[a-zA-Z0-9_-]{1,56}$/.test(id);
}

// Only persist the identifiers needed to restore the original account and token.
export function imageExecutionSnapshot({ accountKey, tokenId, channelId, model }: GatewayExecutionContext): GatewayExecutionContext {
    return { accountKey, tokenId, channelId, model };
}

type ImageTaskResponse = {
    object?: string;
    task_id?: string;
    status?: string;
    created_at?: number;
    completed_at?: number;
    response?: unknown;
    error?: { message?: string };
};

export function taskMessage(message: unknown, fallback: string) {
    if (typeof message !== "string" || !message.trim()) return fallback;
    // A worker failure may contain the serialized upstream error envelope.
    try {
        const payload = JSON.parse(message);
        message = payload?.error?.message || payload?.message || fallback;
    } catch {
        // Plain-text errors are also part of the protocol.
    }
    return typeof message === "string" ? message.replace(/(?:Bearer\s+|\bsk-)[^\s"',}]+/gi, "***").slice(0, 2000) : fallback;
}

export function parseGatewayImageTask(
    payload: ImageTaskResponse,
    execution: GatewayExecutionContext,
    parseImages: (response: unknown) => string[],
    expectedId?: string,
): CanvasImageTask {
    const id = payload?.task_id;
    if (!id || !isGatewayImageTaskId(id) || (expectedId && expectedId !== id) || payload.object !== "image.task") {
        throw new Error(expectedId ? "图片任务返回的任务编号不匹配" : "未收到有效的图片任务编号，请先核实生成结果，避免重复提交");
    }
    const task: CanvasImageTask = {
        id, object: "image.task", status: "queued", progress: 0,
        gatewayExecution: imageExecutionSnapshot(execution), channelId: execution.channelId, model: execution.model,
        created_at: payload.created_at ? String(payload.created_at) : undefined,
        completed_at: payload.completed_at ? String(payload.completed_at) : undefined,
    };
    switch (payload.status) {
        case "pending": return task;
        case "processing": return { ...task, status: "processing", progress: undefined };
        case "failed": return { ...task, status: "failed", error: { message: taskMessage(payload.error?.message, "图片生成失败") } };
        case "succeeded": {
            try {
                const result = typeof payload.response === "string" ? JSON.parse(payload.response) : payload.response;
                const urls = parseImages(result);
                return { ...task, status: "completed", progress: 100, image_urls: urls, image_url: urls[0], url: urls[0] };
            } catch {
                return { ...task, status: "failed", error: { message: "图片任务已完成，但未返回有效图片" }, error_detail: "invalid_result" };
            }
        }
        default: throw new Error("无法识别图片任务状态");
    }
}

export async function fetchGatewayImageTask(id: string, execution?: GatewayExecutionContext, signal?: AbortSignal) {
    signal?.throwIfAborted();
    if (!isGatewayImageTaskId(id)) throw Object.assign(new Error("缺少有效的站内图片任务编号，无法续查"), { retryable: false });
    if (!execution) throw Object.assign(new Error("缺少图片任务的原账号和令牌快照，无法安全续查"), { code: "missing_token" });
    let headers: Record<string, string>;
    try {
        headers = gatewayRelayHeaders(restoreGatewayExecution(useConfigStore.getState().config, execution));
    } catch (error) {
        throw Object.assign(error as Error, { code: "invalid_token" });
    }
    const response = await fetch(`${gatewayRelayBasePath()}/images/generations/${encodeURIComponent(id)}`, {
        method: "GET", headers, signal, cache: "no-store",
    });
    const payload = await response.json().catch(() => null);
    signal?.throwIfAborted();
    // A request that finished after an account change must not update the new account's records.
    restoreGatewayExecution(useConfigStore.getState().config, execution);
    if (!response.ok) {
        const message = response.status === 404 && payload?.error?.code === "task_not_found"
            ? "图片任务不存在或已过期"
            : taskMessage(payload?.error?.message || payload?.msg, "读取图片任务失败");
        throw Object.assign(new Error(message), { status: response.status, code: payload?.error?.code });
    }
    return payload as ImageTaskResponse;
}
