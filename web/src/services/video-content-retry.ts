"use client";

/**
 * 成片取回失败的有界重试策略。
 *
 * 视频任务本身完成后，画布还要再走一遍「下载 /content → 上传对象存储」。
 * 这一步失败时上游其实已经出片了，不能当成生成失败直接丢弃；但如果无限重试，
 * 界面就会永远停在「生成中」，用户看不到任何原因（线上出现过卡 113 分钟的例子）。
 * 因此这里给出一个明确的次数上限：前几次继续重试，超过上限后转成可重试的失败态。
 */
export const VIDEO_CONTENT_MAX_FAILURES = 6;

/** 上游任务已完成、但成片取不回来时使用的错误码。 */
export const VIDEO_CONTENT_UNAVAILABLE = "video_content_unavailable";

export type VideoContentRetryDecision =
    | { action: "retry"; failures: number }
    | { action: "fail"; failures: number; message: string };

export type PollFailureOutcome =
    | { action: "keep-generating"; contentFailures?: number }
    | { action: "fail"; contentFailures?: number; message: string };

export function isVideoContentUnavailableError(error: unknown) {
    if (!error || typeof error !== "object") return false;
    return (error as { code?: unknown }).code === VIDEO_CONTENT_UNAVAILABLE;
}

/**
 * 记录一次成片取回失败。failures 是此前连续失败的次数。
 * 达到上限时返回 fail，并带上可读原因；否则返回 retry 与新的计数。
 */
export function nextVideoContentRetry(failures: number, reason: string): VideoContentRetryDecision {
    const previous = Number.isFinite(failures) && failures > 0 ? Math.floor(failures) : 0;
    const next = previous + 1;
    if (next < VIDEO_CONTENT_MAX_FAILURES) return { action: "retry", failures: next };
    const detail = (reason || "").trim() || "未知错误";
    return { action: "fail", failures: next, message: `视频已生成，但成片取回失败（已重试 ${next} 次）：${detail}` };
}

/** 任务恢复正常推进时清空计数，避免上一轮的失败影响下一次重试。 */
export function resetVideoContentFailures(failures: number | undefined): number | undefined {
    return failures ? 0 : undefined;
}

/**
 * 一次轮询失败后该怎么办。
 *
 * - 成片取不回来（任务已完成）：有界重试，达到上限转失败并给出原因；
 * - 其它暂时性错误（网络中断、状态接口 5xx）：继续等，并清空成片失败计数；
 * - 其余错误：立即失败，保留原有行为。
 */
export function decidePollFailure(input: {
    contentUnavailable: boolean;
    transient: boolean;
    contentFailures?: number;
    reason: string;
}): PollFailureOutcome {
    if (input.contentUnavailable) {
        const decision = nextVideoContentRetry(input.contentFailures ?? 0, input.reason);
        if (decision.action === "retry") return { action: "keep-generating", contentFailures: decision.failures };
        return { action: "fail", contentFailures: decision.failures, message: decision.message };
    }
    if (input.transient) return { action: "keep-generating", contentFailures: resetVideoContentFailures(input.contentFailures) };
    return { action: "fail", message: input.reason };
}
