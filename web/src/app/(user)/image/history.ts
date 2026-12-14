import { gatewayTokenId } from "@/lib/gateway-models";
import { isGatewayImageTaskId } from "@/services/api/gateway-image";
import type { CanvasImageTask } from "@/services/api/image";

// 原图写入失败时保留内联数据，不能只留下空的 storageKey。
export function durableImageUrl(image: { storageKey?: string; dataUrl?: string }) {
    return image.storageKey ? "" : image.dataUrl || "";
}

type SavedLog = {
    status: string; task?: CanvasImageTask; errors: string[]; model: string;
    config: { imageChannelId?: string; activeChannelId?: string };
};

/** 旧版把任务降成 ID 后误报失败。只用同账号日志原本记录的渠道续查，不重新提交。 */
export function resumeInterruptedImage<T extends SavedLog>(log: T, accountKey: string): T {
    const task = log.task;
    if (!accountKey.startsWith("gateway:") || !task || !isGatewayImageTaskId(task.id) || log.status !== "失败") return log;
    if (task.gatewayExecution) {
        if (task.gatewayExecution.accountKey !== accountKey || (task.taskPollFailures ?? 0) < 3) return log;
        return { ...log, status: "生成中", errors: [], task: { ...task, status: "queued", taskPollFailures: 0, error: undefined } };
    }
    if (!log.errors?.[0]?.includes("缺少图片任务的原账号和令牌快照")) return log;
    const channelId = log.config.imageChannelId || log.config.activeChannelId;
    const tokenId = gatewayTokenId(channelId);
    if (!channelId || !tokenId || !log.model || (task.channelId && task.channelId !== channelId)) return log;
    return { ...log, status: "生成中", errors: [], task: { ...task, status: "queued", error: undefined,
        gatewayExecution: { accountKey, tokenId, channelId, model: log.model } } };
}
