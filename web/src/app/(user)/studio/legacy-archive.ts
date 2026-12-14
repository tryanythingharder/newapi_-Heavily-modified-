import { strFromU8, unzipSync } from "fflate";

export type LegacyItem = {
    id: string;
    prompt: string;
    url: string;
    model: string;
    createdAt: number;
    favorite: boolean;
    collection?: string;
};

type Manifest = {
    version: number;
    backupPart?: { id: string; index: number; total: number };
    favoriteCollections?: { id: string; name: string }[];
    tasks?: { id: string; prompt: string; apiModel?: string; createdAt: number; outputImages: string[]; isFavorite?: boolean; favoriteCollectionIds?: string[] }[];
    imageFiles: Record<string, { path: string; createdAt?: number }>;
};

export class LegacyImportError extends Error {}

const MB = 1024 * 1024;
const invalidArchive = "无法识别备份，请选择旧图像工场导出的任务 ZIP。";

function readManifest(bytes: Uint8Array): Manifest {
    let found = false;
    const files = unzipSync(bytes, {
        filter: ({ name, originalSize, size }) => {
            if (name !== "manifest.json") return false;
            if (found || Math.max(originalSize, size) > 64 * MB) throw new LegacyImportError("备份清单重复或超过 64 MB。");
            found = true;
            return true;
        },
    });
    if (!found) throw new LegacyImportError(invalidArchive);
    const text = strFromU8(files["manifest.json"]);
    // 旧工场默认同时导出配置。遇到配置直接退出，不解析其中的凭据。
    if (/"settings"\s*:/.test(text)) throw new LegacyImportError("备份含配置，请取消勾选“包含配置”后重新导出任务和图片。");
    const data: Manifest = JSON.parse(text);
    if (data?.version !== 3 || !data.imageFiles || typeof data.imageFiles !== "object" || Array.isArray(data.imageFiles) || Object.hasOwn(data, "settings")) throw new LegacyImportError(invalidArchive);
    return data;
}

function validateParts(manifests: Manifest[]) {
    const first = manifests[0].backupPart;
    if (!first && manifests.length === 1) return;
    const indexes = new Set<number>();
    for (const { backupPart: part } of manifests) {
        if (!first || !part || typeof part.id !== "string" || !part.id || part.id !== first.id || part.total !== first.total || !Number.isInteger(part.index) || part.index < 1 || part.index > part.total || indexes.has(part.index)) {
            throw new LegacyImportError("一次只能导入一份备份，请勿混选或重复选择分卷。");
        }
        indexes.add(part.index);
    }
    if (indexes.size !== first?.total) throw new LegacyImportError("缺少分卷，请一次选中同一份备份的全部 ZIP 文件。");
}

function imageDataUrl(bytes: Uint8Array) {
    const header = strFromU8(bytes.subarray(0, 12), true);
    let mime: string;
    if (header.startsWith("\x89PNG\r\n\x1a\n")) mime = "image/png";
    else if (header.startsWith("\xff\xd8\xff")) mime = "image/jpeg";
    else if (header.startsWith("RIFF") && header.endsWith("WEBP")) mime = "image/webp";
    else if (/^GIF8[79]a/.test(header)) mime = "image/gif";
    else return null;

    // 每块长度是 3 的倍数，只有最后一块可能产生 Base64 补位。
    const chunks = [];
    const step = 3 * 8192;
    for (let i = 0; i < bytes.length; i += step) chunks.push(btoa(String.fromCharCode(...bytes.subarray(i, i + step))));
    return `data:${mime};base64,${chunks.join("")}`;
}

export async function readLegacyArchive(files: File[], progress: (text: string) => void) {
    if (!files.length) throw new LegacyImportError(invalidArchive);
    const manifests: Manifest[] = [];
    for (const file of files) {
        progress(`正在检查备份 ${manifests.length + 1} / ${files.length}`);
        if (file.size > 512 * MB) throw new LegacyImportError("单个 ZIP 超过 512 MB，请使用旧图像工场分卷导出的备份。");
        manifests.push(readManifest(new Uint8Array(await file.arrayBuffer())));
    }
    validateParts(manifests);

    // 任务和收藏夹可能与其原图不在同一分卷，图片路径也只在当前分卷内唯一。
    const collections = new Map<string, string>();
    const images = new Map<string, { part: number; path: string; createdAt?: number }>();
    for (const [part, manifest] of manifests.entries()) {
        for (const folder of manifest.favoriteCollections ?? []) {
            if (typeof folder?.id === "string" && typeof folder.name === "string" && folder.name.trim()) collections.set(folder.id, folder.name.trim());
        }
        for (const [id, image] of Object.entries(manifest.imageFiles)) {
            if (typeof image?.path === "string" && /^images\/[^/\\]+\.(png|jpe?g|webp|gif)$/i.test(image.path)) images.set(id, { part, path: image.path, createdAt: image.createdAt });
        }
    }

    const plans = files.map(() => new Map<string, Omit<LegacyItem, "url">[]>());
    const seen = new Set<string>();
    let missing = 0;
    let duplicates = 0;
    for (const { tasks } of manifests) {
        for (const task of tasks ?? []) {
            if (!Array.isArray(task?.outputImages) || typeof task.id !== "string" || !task.id) continue;
            const folder = Array.isArray(task.favoriteCollectionIds) ? task.favoriteCollectionIds.map((id) => collections.get(id)).find(Boolean) : undefined;
            const favorite = Boolean(folder) || task.isFavorite === true;
            for (const imageId of task.outputImages) {
                const image = images.get(imageId);
                const createdAt = task.createdAt ?? image?.createdAt;
                if (!image || typeof createdAt !== "number" || !Number.isSafeInteger(createdAt) || createdAt <= 0 || createdAt > 8.64e15) {
                    missing++;
                    continue;
                }
                const id = `legacy:${encodeURIComponent(task.id)}:${encodeURIComponent(imageId)}`;
                if (seen.has(id)) {
                    duplicates++;
                    continue;
                }
                seen.add(id);
                const plan = plans[image.part];
                const outputs = plan.get(image.path) ?? [];
                outputs.push({ id, prompt: typeof task.prompt === "string" ? task.prompt : "", model: typeof task.apiModel === "string" ? task.apiModel : "未知模型", createdAt, favorite, collection: favorite ? folder || "默认" : undefined });
                plan.set(image.path, outputs);
            }
        }
    }

    const total = seen.size + missing;
    const items: LegacyItem[] = [];
    for (const [index, plan] of plans.entries()) {
        if (!plan.size) continue;
        progress(`正在读取原图，文件 ${index + 1} / ${files.length}`);
        let size = 0;
        const originals = unzipSync(new Uint8Array(await files[index].arrayBuffer()), {
            filter: (entry) => {
                if (!plan.has(entry.name)) return false;
                size += Math.max(entry.size, entry.originalSize);
                if (size > 512 * MB) throw new LegacyImportError("单个分卷解压后的原图超过 512 MB，无法导入。");
                return true;
            },
        });
        for (const [path, outputs] of plan) {
            const url = originals[path] && imageDataUrl(originals[path]);
            delete originals[path];
            if (url) {
                for (const output of outputs) items.push({ ...output, url });
            } else {
                missing += outputs.length;
            }
            progress(`正在整理作品，已处理 ${items.length + missing} / ${total}`);
            await new Promise((resolve) => setTimeout(resolve, 0));
        }
    }
    if (!items.length) throw new LegacyImportError(missing ? "找不到可用的输出原图，请检查备份是否完整。" : "备份中没有生成作品。");
    return { items, missing, duplicates };
}
