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

export async function collectWorks(accountKey: string, active: () => boolean) {
    async function read(kind: MediaKind, driver: typeof imageDriver) {
        const logs: Log[] = [];
        await createPageHistoryStorage(driver, accountKey, active).iterate<Log, void>((log) => { logs.push(log); });
        return worksFromLogs(kind, logs);
    }
    const [images, videos, { imported, favorites }] = await Promise.all([
        read("image", imageDriver), read("video", videoDriver), readLocalWorks(worksStorage(accountKey, active)),
    ]);
    return [...imported, ...images, ...videos].map((item: LibraryItem) => ({ ...item, favorite: favorites.get(item.id) ?? item.favorite }));
}

/** 只解析当前页作品的地址，避免把整个账号的历史图片一次性读进内存。 */
export async function loadWorksPage(accountKey: string, active: () => boolean, options: { page: number; pageSize: number; filter: WorksFilter; search: string; newestFirst: boolean; includeUnavailableImages?: boolean }) {
    const all = await collectWorks(accountKey, active);
    const counts = { all: 0, image: 0, video: 0, favorite: 0 };
    for (const item of all) {
        if (item.url || item.storageKey) { counts.all++; if (item.kind === "image") counts.image++; else counts.video++; if (item.favorite) counts.favorite++; }
    }
    const query = options.search.trim().toLowerCase();
    const filtered = all.filter((item) => {
        if (!item.url && !item.storageKey) return false;
        if (options.filter === "favorite" ? !item.favorite : options.filter !== "all" && item.kind !== options.filter) return false;
        return !query || (item.prompt || "").toLowerCase().includes(query) || (item.model || "").toLowerCase().includes(query);
    });
    filtered.sort((a, b) => options.newestFirst ? b.createdAt - a.createdAt : a.createdAt - b.createdAt);
    const start = options.page * options.pageSize;
    const slice = filtered.slice(start, start + options.pageSize);
    const resolved = await Promise.all(slice.map(async (item) => {
        if (item.url) return item;
        const url = await (item.kind === "image" ? resolveImageUrl : resolveMediaUrl)(item.storageKey, "").catch(() => "");
        return { ...item, url };
    }));
    return { items: resolved.filter((item) => item.url || (options.includeUnavailableImages && item.kind === "image" && item.storageKey)), total: filtered.length, counts };
}

export function groupWorks(items: LibraryItem[], filter: WorksFilter, newestFirst: boolean, limit = Infinity, now = dayjs()) {
    const groups = new Map<string, LibraryItem[]>();
    let missing = 0;
    let count = 0;
    const filtered = items.filter((item) => filter === "all" || (filter === "favorite" ? item.favorite : item.kind === filter));
    filtered.sort((a, b) => newestFirst ? b.createdAt - a.createdAt : a.createdAt - b.createdAt);
    const yesterday = now.subtract(1, "day");
    for (const item of filtered) {
        if (!item.url && !(item.kind === "image" && item.storageKey)) {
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

/** 只读取当前账户下指定的作品，子图编号不可退回同批次第一张。 */
export async function readWorkRecord(id: string, accountKey: string, active: () => boolean, sourceLogId?: string): Promise<LibraryItem | null> {
    if (!active()) return null;
    if (id.startsWith("legacy:")) {
        const work = await readImportedWork(id, accountKey, active);
        return active() && work?.id === id ? work : null;
    }
    const kind = id.startsWith("video:") ? "video" : "image";
    const raw = id.replace(/^(image|video):/, "");
    // 多图任务的日志 ID 和子图 ID 都可能含有冒号，列表项已有日志 ID 时直接用它定位。
    const logId = sourceLogId || (kind === "image" ? raw.slice(0, raw.lastIndexOf(":")) : raw);
    if (!logId || (kind === "image" && !raw.startsWith(logId + ":"))) return null;
    const log = await createPageHistoryStorage(kind === "image" ? imageDriver : videoDriver, accountKey, active).getItem<Log>(logId);
    if (!active() || log?.id !== logId) return null;
    return worksFromLogs(kind, [log]).find((work) => work.id === kind + ":" + raw) ?? null;
}

export async function resolveWork(id: string, accountKey: string, active: () => boolean): Promise<LibraryItem | null> {
    const item = await readWorkRecord(id, accountKey, active);
    if (!item || !active() || (!item.url && !item.storageKey && item.status !== "成功")) return null;
    const resolve = item.kind === "image" ? resolveImageUrl : resolveMediaUrl;
    const url = item.url || (item.storageKey ? await resolve(item.storageKey, "").catch(() => "") : "");
    return active() ? { ...item, url, prompt: item.prompt || "" } : null;
}
