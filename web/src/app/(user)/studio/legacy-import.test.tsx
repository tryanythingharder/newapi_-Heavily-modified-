import assert from "node:assert/strict";
import { test } from "node:test";
import { strToU8, zipSync } from "fflate";

import { readLegacyArchive } from "./legacy-archive";

const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const original = Uint8Array.from(atob(png), (char) => char.charCodeAt(0));
const task = { id: "t", createdAt: 1720000000123, prompt: "一座山", apiModel: "gpt-image-2", outputImages: ["a"] };
const imageFiles = { a: { path: "images/a.png" } };
const images = { "images/a.png": original };

function backup(manifest: object, entries: Record<string, Uint8Array> = {}) {
    const bytes = zipSync({ "manifest.json": strToU8(JSON.stringify({ version: 3, imageFiles: {}, ...manifest })), ...entries });
    return new File([bytes], "backup.zip", { type: "application/zip" });
}

const read = (...files: File[]) => readLegacyArchive(files, () => {});

test("只导入生成原图，保留时间、提示词、模型和首个有效收藏夹，重复导入 ID 稳定", async () => {
    const file = backup(
        {
            tasks: [{ ...task, inputImageIds: ["input"], favoriteCollectionIds: ["removed", "f", "g"], rawResponsePayload: "ignored" }],
            favoriteCollections: [
                { id: "f", name: "风景" },
                { id: "g", name: "其他" },
            ],
            imageFiles: { ...imageFiles, input: { path: "images/input.png" } },
            thumbnailFiles: { a: { path: "thumbnails/a.png" } },
        },
        { ...images, "images/input.png": original, "thumbnails/a.png": strToU8("thumbnail") },
    );
    const result = await read(file);
    assert.deepEqual(result.items, [{ id: "legacy:t:a", createdAt: task.createdAt, prompt: task.prompt, model: task.apiModel, favorite: true, collection: "风景", url: "data:image/png;base64," + png }]);
    assert.deepEqual(await read(file), result);
});

test("按分卷定位同名文件，恢复多图任务，跳过重复、缺图和伪装图片", async () => {
    const first = backup({ backupPart: { id: "batch", index: 1, total: 2 }, tasks: [{ ...task, isFavorite: true, outputImages: ["a", "b", "a", "c", "d", "e"] }], imageFiles }, images);
    const second = backup(
        { backupPart: { id: "batch", index: 2, total: 2 }, imageFiles: { b: { path: "images/a.png" }, c: { path: "images/c.png" }, d: { path: "images/d.png" } } },
        { "images/a.png": Uint8Array.from(atob("R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=="), (char) => char.charCodeAt(0)), "images/c.png": strToU8("<svg />") },
    );
    const result = await read(second, first);
    assert.equal(result.items.length, 2);
    assert.ok(result.items.every((item) => item.favorite && item.collection === "默认"));
    assert.equal(result.items.find((item) => item.id.endsWith(":a"))?.url, "data:image/png;base64," + png);
    assert.match(result.items.find((item) => item.id.endsWith(":b"))?.url ?? "", /^data:image\/gif/);
    assert.equal(result.duplicates, 1);
    assert.equal(result.missing, 3);
});

test("拒绝夹带配置的备份、不完整分卷、混选、空任务和全部缺图的备份", async () => {
    const part = backup({ backupPart: { id: "batch", index: 1, total: 2 } });
    await assert.rejects(read(backup({ settings: {}, tasks: [task], imageFiles }, images)), /包含配置/);
    await assert.rejects(read(part), /缺少分卷/);
    await assert.rejects(read(part, part), /重复选择/);
    await assert.rejects(read(part, backup({})), /混选/);
    await assert.rejects(read(backup({ tasks: [] })), /没有生成作品/);
    await assert.rejects(read(backup({ tasks: [task], imageFiles })), /找不到可用/);
});
