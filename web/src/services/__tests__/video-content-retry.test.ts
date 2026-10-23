import assert from "node:assert/strict";
import { test } from "node:test";

import { decidePollFailure, isVideoContentUnavailableError, nextVideoContentRetry, resetVideoContentFailures, VIDEO_CONTENT_MAX_FAILURES } from "../video-content-retry";

test("成片取回失败在达到上限前一直重试", () => {
    let failures = 0;
    for (let attempt = 1; attempt < VIDEO_CONTENT_MAX_FAILURES; attempt += 1) {
        const decision = nextVideoContentRetry(failures, "视频内容下载失败：502");
        assert.equal(decision.action, "retry");
        assert.equal(decision.failures, attempt);
        failures = decision.failures;
    }
});

test("达到上限后转成带原因的失败态", () => {
    const decision = nextVideoContentRetry(VIDEO_CONTENT_MAX_FAILURES - 1, "视频内容下载失败：502");
    assert.equal(decision.action, "fail");
    assert.equal(decision.failures, VIDEO_CONTENT_MAX_FAILURES);
    assert.match((decision as { message: string }).message, /视频已生成，但成片取回失败/);
    assert.match((decision as { message: string }).message, /502/);
});

test("用已持久化的计数继续累计，不会从头重试", () => {
    const decision = nextVideoContentRetry(4, "上游没有返回可用的视频地址");
    assert.equal(decision.action, "retry");
    assert.equal(decision.failures, 5);
});

test("非法计数按 0 处理，空原因有兜底文案", () => {
    assert.equal(nextVideoContentRetry(Number.NaN, "x").failures, 1);
    assert.equal(nextVideoContentRetry(-3, "x").failures, 1);
    const decision = nextVideoContentRetry(VIDEO_CONTENT_MAX_FAILURES - 1, "   ");
    assert.equal(decision.action, "fail");
    assert.match((decision as { message: string }).message, /未知错误/);
});

test("只把带专用错误码的错误当成成片取回失败", () => {
    assert.equal(isVideoContentUnavailableError({ code: "video_content_unavailable" }), true);
    assert.equal(isVideoContentUnavailableError(new Error("视频内容下载失败：502")), false);
    assert.equal(isVideoContentUnavailableError({ code: "insufficient_quota" }), false);
    assert.equal(isVideoContentUnavailableError(null), false);
    assert.equal(isVideoContentUnavailableError("video_content_unavailable"), false);
});

test("任务恢复推进时清空失败计数", () => {
    assert.equal(resetVideoContentFailures(3), 0);
    assert.equal(resetVideoContentFailures(0), undefined);
    assert.equal(resetVideoContentFailures(undefined), undefined);
});

test("成片取不回来：先保持生成中，达到上限才失败", () => {
    const first = decidePollFailure({ contentUnavailable: true, transient: false, contentFailures: 0, reason: "视频内容下载失败：502" });
    assert.deepEqual(first, { action: "keep-generating", contentFailures: 1 });

    const last = decidePollFailure({ contentUnavailable: true, transient: false, contentFailures: VIDEO_CONTENT_MAX_FAILURES - 1, reason: "视频内容下载失败：502" });
    assert.equal(last.action, "fail");
    assert.match((last as { message: string }).message, /视频已生成/);
});

test("暂时性错误继续等，并清空成片失败计数", () => {
    const outcome = decidePollFailure({ contentUnavailable: false, transient: true, contentFailures: 4, reason: "timeout" });
    assert.deepEqual(outcome, { action: "keep-generating", contentFailures: 0 });
});

test("成片失败优先于暂时性错误判定", () => {
    const outcome = decidePollFailure({ contentUnavailable: true, transient: true, contentFailures: 2, reason: "502" });
    assert.deepEqual(outcome, { action: "keep-generating", contentFailures: 3 });
});

test("不可重试的错误立即失败，并原样保留原因", () => {
    const outcome = decidePollFailure({ contentUnavailable: false, transient: false, contentFailures: 3, reason: "invalid_request" });
    assert.deepEqual(outcome, { action: "fail", message: "invalid_request" });
});

test("模拟轮询：6 次失败后界面不再停在生成中", () => {
    // 与 pollPendingLogOnce 的 catch 分支同构：每 5 秒一次。
    const statuses: string[] = [];
    let contentFailures: number | undefined;
    for (let poll = 0; poll < 10; poll += 1) {
        const outcome = decidePollFailure({ contentUnavailable: true, transient: false, contentFailures, reason: "视频内容下载失败：502" });
        if (outcome.action === "keep-generating") {
            contentFailures = outcome.contentFailures;
            statuses.push("生成中");
            continue;
        }
        statuses.push("失败");
        break;
    }
    assert.deepEqual(statuses, ["生成中", "生成中", "生成中", "生成中", "生成中", "失败"]);
    // 6 次轮询 × 5 秒 = 30 秒，远小于此前实测的 10 分钟以上。
    assert.equal(statuses.length * 5, 30);
});
