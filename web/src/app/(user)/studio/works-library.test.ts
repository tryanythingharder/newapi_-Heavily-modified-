import assert from "node:assert/strict";
import { test } from "node:test";
import dayjs from "dayjs";

import { createPageHistoryStorage } from "@/components/workflows/page-history-storage";
import { groupWorks, importWorks, readLocalWorks, resolveLogWorks, type LibraryItem } from "./works-library";

const now = dayjs("2026-01-01T00:01:00");
const work: LibraryItem = { id: "image:log:i", kind: "image", url: "data:image/png;base64,AA==", model: "m", prompt: "p", status: "成功", createdAt: now.valueOf() };

test("作品 ID 与工作台保持一致，只统计缺失原图的成功记录，跳过正在生成和失败的空任务", async () => {
    const log = { id: "log", model: work.model, prompt: work.prompt, status: "成功", createdAt: work.createdAt };
    const images = await resolveLogWorks("image", [
        { ...log, images: [{ id: "i", dataUrl: work.url }, { id: "missing", dataUrl: "" }] },
        { ...log, id: "empty", images: [] }, { ...log, id: "p", status: "生成中" }, { ...log, id: "f", status: "失败" },
    ]);
    const videos = await resolveLogWorks("video", [{ ...log, video: { url: "blob:video" } }]);
    const result = groupWorks([...images, ...videos], "all", true, Infinity, now);
    assert.equal(result.missing, 2);
    assert.equal(result.count, 2);
    assert.deepEqual(result.groups.get("今天")?.map((item) => item.id), [work.id, "video:log"]);
});

test("按本地日期跨年分组，支持正反序、类型、收藏及紧凑模式", () => {
    const yesterday = { ...work, id: "v", kind: "video" as const, createdAt: now.subtract(2, "minute").valueOf(), favorite: true };
    const older = { ...work, id: "older", createdAt: now.subtract(2, "day").valueOf() };
    const items = [yesterday, older, work];
    assert.deepEqual([...groupWorks(items, "all", true, Infinity, now).groups.keys()], ["今天", "昨天", "2025年12月30日"]);
    const compact = groupWorks(items, "all", false, 1, now);
    assert.equal(compact.count, 3);
    assert.deepEqual([...compact.groups.values()], [[older]]);
    assert.equal(groupWorks(items, "image", true).count, 2);
    assert.deepEqual([...groupWorks(items, "favorite", true).groups.values()], [[yesterday]]);
    assert.deepEqual([...groupWorks(items, "video", true).groups.values()], [[yesterday]]);
});

test("导入原图与收藏按账号隔离，重复导入只保留一张并保留手动取消收藏的选择", async () => {
    const entries = new Map<string, unknown>();
    const driver = {
        keys: async () => [...entries.keys()],
        getItem: async <T>(key: string) => (entries.get(key) as T) ?? null,
        setItem: async <T>(key: string, value: T) => { entries.set(key, value); return value; },
        removeItem: async (key: string) => { entries.delete(key); },
    };
    let active = true;
    const first = createPageHistoryStorage(driver, "gateway:1", () => active);
    const second = createPageHistoryStorage(driver, "gateway:11", () => true);
    const item = { ...work, id: "legacy:t:i", favorite: true, collection: "风景" };
    await importWorks(first, [item]);
    await first.setItem("favorite:" + item.id, false);
    await first.setItem("favorite:" + work.id, true);
    await importWorks(first, [item]);
    const { imported, favorites } = await readLocalWorks(first);
    assert.deepEqual(imported, [{ ...item, mimeType: "image/png" }]);
    assert.equal(favorites.get(item.id), false);
    assert.equal(favorites.get(work.id), true);
    assert.deepEqual(await second.keys(), []);
    active = false;
    await importWorks(first, [{ ...item, id: "legacy:t:other" }]);
    assert.deepEqual(await first.keys(), []);
    assert.equal(entries.size, 3);
});
