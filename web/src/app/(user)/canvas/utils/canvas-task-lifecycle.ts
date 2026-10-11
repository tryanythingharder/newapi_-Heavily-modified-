import { CanvasNodeType, type CanvasNodeData, type CanvasNodeMetadata } from "../types";

export type TaskPollFailure = "auth" | "permanent" | "temporary";
export const UNKNOWN_SUBMISSION_MESSAGE = "提交结果未知，未收到真实远端任务 ID，不能自动重发。请先核实任务状态，再决定是否手动重新生成。";
export const INTERRUPTED_SYNC_MESSAGE = "页面刷新后同步生成已中断，不能恢复轮询或自动重发。请核实生成结果后手动重新生成。";

export function realRemoteTaskId(value: unknown): string {
    return typeof value === "string" && value.trim() && !/^(client_|local_|sync_)/i.test(value.trim()) ? value.trim() : "";
}

export function canvasVideoTaskId(metadata?: CanvasNodeMetadata): string {
    return realRemoteTaskId(metadata?.remoteTaskId) || realRemoteTaskId(metadata?.videoTaskVideoId) || realRemoteTaskId(metadata?.videoTaskId) || metadata?.videoTaskTranslation?.taskIds.map(realRemoteTaskId).find(Boolean) || "";
}

export function canvasRecoverableTaskId(node: CanvasNodeData, embedded = false): string {
    if (node.type === CanvasNodeType.Video) return canvasVideoTaskId(node.metadata);
    if (embedded && !node.metadata?.workflowRef) return "";
    if (node.type === CanvasNodeType.Image || node.type === CanvasNodeType.Panorama) return realRemoteTaskId(node.metadata?.imageTaskId);
    if (node.type === CanvasNodeType.Audio) return realRemoteTaskId(node.metadata?.audioTaskId);
    return "";
}

export function resetInterruptedGeneration(nodes: CanvasNodeData[], embedded = false): CanvasNodeData[] {
    return nodes.map((node) => {
        if (node.metadata?.status !== "loading") return node;
        const taskId = canvasRecoverableTaskId(node, embedded);
        if (taskId) {
            if (!embedded || node.metadata.workflowRef || node.metadata.gatewayExecution) return node;
            return { ...node, metadata: { ...node.metadata, status: "error", taskPollFailure: "auth", errorDetails: "缺少原账号和令牌快照，无法安全恢复该任务；不会改用当前默认令牌。" } };
        }
        const synchronous = node.type === CanvasNodeType.Text || (embedded && !node.metadata.workflowRef && node.type !== CanvasNodeType.Video);
        return { ...node, metadata: { ...node.metadata, status: "error", taskPollFailure: undefined, errorDetails: synchronous ? INTERRUPTED_SYNC_MESSAGE : UNKNOWN_SUBMISSION_MESSAGE } };
    });
}

export function classifyTaskPollError(error: unknown): TaskPollFailure {
    const failure = error as { status?: number; statusCode?: number; code?: string; response?: { status?: number }; retryable?: boolean } | null;
    const status = failure?.status ?? failure?.statusCode ?? failure?.response?.status;
    const code = failure?.code || "";
    if (status === 401 || status === 403 || /auth|token|account|identity|credential|session/i.test(code)) return "auth";
    if (status === 408 || status === 425 || status === 429 || (status !== undefined && status >= 500)) return "temporary";
    if (status !== undefined && status >= 400 && status < 500) return "permanent";
    if (failure?.retryable === false) return "permanent";
    return "temporary";
}

export function taskPollErrorMetadata(metadata: CanvasNodeMetadata | undefined, error: unknown): CanvasNodeMetadata {
    const kind = classifyTaskPollError(error);
    const failures = (metadata?.taskPollFailures || 0) + 1;
    const retrying = kind === "temporary" && failures < 3;
    const detail = error instanceof Error ? error.message : "任务查询失败";
    const hint = kind === "auth" ? "原任务授权不可用，请恢复原账号/令牌权限后重试查询，不会重新提交任务。"
        : kind === "permanent" ? "任务无法继续查询，已停止轮询。"
        : retrying ? `暂时无法查询任务，将重试查询（${failures}/3），不会重新提交。` : "连续查询失败，已暂停轮询；可手动重试查询，不会重新提交任务。";
    return { ...metadata, status: retrying ? "loading" : "error", taskPollFailure: kind, taskPollFailures: failures, errorDetails: `${hint}\n${detail}` };
}

/** Only the run that still owns a node may replace it, including after a retry. */
export function applyCanvasRunUpdate(nodes: CanvasNodeData[], runId: string, update: (nodes: CanvasNodeData[]) => CanvasNodeData[]): CanvasNodeData[] {
    const previous = new Map(nodes.map((node) => [node.id, node]));
    return update(nodes).map((node) => {
        const before = previous.get(node.id);
        if (before === node) return node;
        if (before?.metadata?.generationRunId && before.metadata.generationRunId !== runId) return before;
        return { ...node, metadata: { ...node.metadata, generationRunId: runId } };
    });
}

export function isCanvasTaskCurrent(current: CanvasNodeData | undefined, snapshot: CanvasNodeData): boolean {
    return Boolean(current && current.metadata?.generationRunId === snapshot.metadata?.generationRunId
        && canvasRecoverableTaskId(current) === canvasRecoverableTaskId(snapshot));
}
