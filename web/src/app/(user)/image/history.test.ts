import { test } from "node:test";
import assert from "node:assert/strict";
import { createPageHistoryStorage } from "@/components/workflows/page-history-storage";
import { useUserStore } from "@/stores/use-user-store";
import { durableImageUrl, resumeInterruptedImage } from "./history";

function memoryDriver() {
    const entries = new Map<string, unknown>([["a:gateway:1", 1], ["b:gateway:11", 2], ["c", 3]]);
    return {
        keys: async () => [...entries.keys()],
        getItem: async <T>(key: string) => (entries.get(key) as T) ?? null,
        setItem: async <T>(key: string, value: T) => { entries.set(key, value); return value; },
        removeItem: async (key: string) => { entries.delete(key); },
    };
}

test("历史只读写当前账号，未确认身份不触碰未分配的记录", async () => {
    const driver = memoryDriver();
    const empty = createPageHistoryStorage(driver, "", () => true);
    await empty.setItem("c", 4);
    await empty.removeItem("c");
    assert.equal(await driver.getItem("c"), 3);
    assert.deepEqual(await empty.keys(), []);
    const scoped = createPageHistoryStorage(driver, "gateway:1", () => true);
    const result: unknown[] = [];
    await scoped.iterate((value, key) => { result.push([key, value]); });
    assert.deepEqual(result, [["a", 1]]);
});

test("同账号续期不影响读取，切换再切回也作废旧请求", async () => {
    const previous = useUserStore.getState();
    try {
        previous.setGatewaySession("1");
        const session = previous.captureAccountSession();
        const driver = memoryDriver();
        const scoped = createPageHistoryStorage(driver, "gateway:1", () => previous.isAccountSessionCurrent(session));
        previous.setGatewaySession("1");
        assert.equal(await scoped.getItem("a"), 1);
        const read = scoped.getItem("a");
        previous.setGatewaySession("2");
        previous.setGatewaySession("1");
        assert.equal(await read, null);
        await scoped.setItem("a", 5);
        assert.equal(await driver.getItem("a:gateway:1"), 1);
    } finally { useUserStore.setState(previous, true); }
});

test("只凭原渠道恢复被误判的任务，不能借用当前默认令牌", () => {
    const log = { status: "失败", model: "test", task: { id: "imgtask_a", status: "failed" }, config: { imageChannelId: "gateway:9" }, errors: ["缺少图片任务的原账号和令牌快照，无法安全续查"] };
    const recovered = resumeInterruptedImage(log, "gateway:1");
    assert.equal(recovered.status, "生成中");
    assert.equal(resumeInterruptedImage(log, ""), log);
    assert.equal(resumeInterruptedImage({ ...log, config: {} }, "gateway:1").status, "失败");
    assert.equal(resumeInterruptedImage({ ...log, errors: ["模型返回失败"] }, "gateway:1").status, "失败");
    assert.equal(durableImageUrl({ dataUrl: "data:image/png;base64,YQ==", storageKey: "" }), "data:image/png;base64,YQ==");
    assert.equal(durableImageUrl({ dataUrl: "blob:local", storageKey: "image:a" }), "");
});
