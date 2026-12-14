import dayjs from "dayjs";
import localforage from "localforage";

import { createPageHistoryStorage, type PageHistoryStorage } from "@/components/workflows/page-history-storage";
import { resolveMediaUrl } from "@/services/file-storage";
import { resolveImageUrl } from "@/services/image-storage";
import type { LegacyItem } from "./legacy-archive";
import { worksFromLogs, type MediaKind, type StudioItem } from "./store";

const imageDriver = localforage.createInstance({ name: "infinite-canvas", storeName: "image_generation_logs" });
const videoDriver = localforage.createInstance({ name: "infinite-canvas", storeName: "video_generation_logs" });
const libraryDriver = localforage.createInstance({ name: "infinite-canvas", storeName: "studio_works" });

type Log = Parameters<typeof worksFromLogs>[1][number];
export type LibraryItem = StudioItem & { favorite?: boolean };
export type WorksFilter = MediaKind | "all" | "favorite";

export function worksStorage(accountKey: string, active: () => boolean) {
    return createPageHistoryStorage(libraryDriver, accountKey, active);
}

export async function readImportedWork(workId: string, accountKey: string, active: () => boolean): Promise<StudioItem | null> {
    if (!workId.startsWith("legacy:")) return null;
    return worksStorage(accountKey, active).getItem<LibraryItem>(workId);
}

export async function importWorks(storage: PageHistoryStorage, items: LegacyItem[]) {
    // 旧工场按任务和原图生成稳定 ID。重复导入不会覆盖用户后来修改的收藏状态。
    for (const item of items) {
        await storage.setItem<LibraryItem>(item.id, { ...item, kind: "image", status: "成功", mimeType: item.url.slice(5, item.url.indexOf(";")) });
    }
}

export async function readLocalWorks(storage: PageHistoryStorage) {
    const imported: LibraryItem[] = [];
    const favorites = new Map<string, boolean>();
    await storage.iterate<LibraryItem | boolean, void>((value, key) => {
        if (typeof value === "boolean") favorites.set(key.slice("favorite:".length), value);
        else imported.push(value);
    });
    return { imported, favorites };
}

export async function resolveLogWorks(kind: MediaKind, logs: Log[]) {
    const resolve = kind === "image" ? resolveImageUrl : resolveMediaUrl;
    const items = worksFromLogs(kind, logs).filter((item) => item.url || item.storageKey || item.status === "成功");
    return Promise.all(items.map(async (item) => {
        // 日志常只保存 storageKey。某一张原图失效时仍保留其他可用作品。
        const url = item.url || (item.storageKey ? await resolve(item.storageKey, "").catch(() => "") : "");
        return { ...item, url, prompt: item.prompt || "" };
    }));
}

export async function loadWorks(accountKey: string, active: () => boolean) {
    async function read(kind: MediaKind, driver: typeof imageDriver) {
        const logs: Log[] = [];
        await createPageHistoryStorage(driver, accountKey, active).iterate<Log, void>((log) => { logs.push(log); });
        return resolveLogWorks(kind, logs);
    }
    const [images, videos, { imported, favorites }] = await Promise.all([
        read("image", imageDriver), read("video", videoDriver), readLocalWorks(worksStorage(accountKey, active)),
    ]);
    return [...imported, ...images, ...videos].map((item: LibraryItem) => ({ ...item, favorite: favorites.get(item.id) ?? item.favorite }));
}

export function groupWorks(items: LibraryItem[], filter: WorksFilter, newestFirst: boolean, limit = Infinity, now = dayjs()) {
    const groups = new Map<string, LibraryItem[]>();
    let missing = 0;
    let count = 0;
    const filtered = items.filter((item) => filter === "all" || (filter === "favorite" ? item.favorite : item.kind === filter));
    filtered.sort((a, b) => newestFirst ? b.createdAt - a.createdAt : a.createdAt - b.createdAt);
    const yesterday = now.subtract(1, "day");
    for (const item of filtered) {
        if (!item.url) {
            missing++;
            continue;
        }
        if (++count > limit) continue;
        const date = dayjs(item.createdAt);
        const label = !item.createdAt || !date.isValid() ? "时间未知" : date.isSame(now, "day") ? "今天" : date.isSame(yesterday, "day") ? "昨天" : date.format("YYYY年M月D日");
        if (!groups.has(label)) groups.set(label, []);
        groups.get(label)!.push(item);
    }
    return { groups, count, missing };
}
