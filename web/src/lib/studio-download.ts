import { strFromU8, Zip, ZipPassThrough } from "fflate";
import { readWorkRecord, type LibraryItem } from "@/app/(user)/studio/works-library";
import { withBasePath } from "@/lib/base-path";
import { downloadRemoteMedia } from "@/services/file-storage";
import { getImageBlob, resolveImageUrl } from "@/services/image-storage";

export type DownloadItem = Pick<LibraryItem, "kind" | "id" | "logId" | "prompt">;

function imageFormat(header: string) {
    if (header.startsWith("\x89PNG\r\n\x1a\n")) return "png";
    if (header.startsWith("\xff\xd8\xff")) return "jpeg";
    if (header.startsWith("RIFF") && header.slice(8, 12) === "WEBP") return "webp";
    if (/^GIF8[79]a/.test(header)) return "gif";
    if (/^ftypavi[fs]/.test(header.slice(4))) return "avif";
    throw new Error("无法识别图片格式");
}

// 只校验，不用 canvas 重编码，保留原始字节、透明度与动图。
export async function verifiedImage(blob: Blob) {
    const format = imageFormat(strFromU8(new Uint8Array(await blob.slice(0, 12).arrayBuffer()), true));
    const data = blob.slice(0, blob.size, "image/" + format);
    if (typeof createImageBitmap === "function") {
        const bitmap = await createImageBitmap(data);
        bitmap.close();
    } else {
        const image = new Image();
        const url = URL.createObjectURL(data);
        try {
            image.src = url;
            await image.decode();
        } finally { URL.revokeObjectURL(url); }
    }
    return { data, extension: format === "jpeg" ? "jpg" : format };
}

function fileName(prompt: string, index: number, batch: boolean) {
    const text = (prompt || "").replace(/[\\/:*?"<>|\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]+/g, " ").trim();
    const chars = Array.from(text);
    const abbreviated = chars.length > 48 && / · v[0-9]+$/.test(text)
        ? [...chars.slice(0, 16), "…", ...chars.slice(-31)] : chars.slice(0, 48);
    const title = abbreviated.join("").replace(/\.(png|jpe?g|webp|gif|avif)$/i, "").replace(/^[. ]+|[. ]+$/g, "");
    return (batch ? String(index + 1).padStart(2, "0") + "-" : "") + (title ? "作品-" + title : "作品");
}

async function original(item: DownloadItem, accountKey: string, active: () => boolean, signal: AbortSignal) {
    // 调用方的 URL 可能属于旧会话，原始地址和存储键只从本账号的精确记录读取。
    const work = await readWorkRecord(item.id, accountKey, active, item.logId);
    if (!active() || !work || work.id !== item.id || work.kind !== "image" || item.kind !== work.kind) return null;
    const key = work.storageKey;
    if (key) {
        const local = await getImageBlob(key).catch(() => null);
        if (!active()) return null;
        const verified = local && await verifiedImage(local).catch(() => null);
        if (verified) return verified;
    }
    const tried = new Set<string>();
    async function attempt(url: string) {
        if (!url || !active() || tried.has(url)) return null;
        tried.add(url);
        try {
            // 先规范化协议相对地址，避免绕开 downloadRemoteMedia 内的代理。
            const source = new URL(url, location.href);
            if (!["blob:", "data:", "https:", "http:"].includes(source.protocol)) return null;
            const blob = await downloadRemoteMedia(source.href, signal);
            return active() ? await verifiedImage(blob) : null;
        } catch { return null; }
    }
    const saved = await attempt(work.url);
    if (saved || !active() || !key?.startsWith("server:")) return saved;
    const resolved = await attempt(await resolveImageUrl(key, "").catch(() => ""));
    if (resolved || !active() || key.startsWith("server:webdav:")) return resolved;
    // 已缓存的签名 URL 也可能过期，最后按同一个对象 ID 读取内容。
    const id = key.slice("server:".length);
    return id ? attempt(withBasePath("/api/files/" + encodeURIComponent(id) + "/content")) : null;
}

// 逐张写入无损 ZIP，避免把全部原图和完整压缩包同时展开为大数组。
async function pack(files: File[], active: () => boolean) {
    const parts: Blob[] = [];
    const zip = new Zip((error, chunk) => {
        if (error) throw error;
        parts.push(new Blob([chunk as BlobPart]));
    });
    for (const file of files) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (!active()) return null;
        const entry = new ZipPassThrough(file.name);
        zip.add(entry);
        entry.push(bytes, true);
    }
    zip.end();
    return new File(parts, "作品-" + files.length + "张.zip", { type: "application/zip" });
}

export async function prepareStudioDownload(items: DownloadItem[], accountKey: string, active: () => boolean, signal: AbortSignal,
    progress: (count: number) => void, previous: (File | null)[] = []) {
    const current = () => !signal.aborted && active();
    const entries: (File | null)[] = [];
    for (const [index, item] of items.entries()) {
        if (!current()) return null;
        let file = previous[index];
        if (!file) {
            const image = await original(item, accountKey, current, signal).catch(() => null);
            if (!current()) return null;
            if (image) file = new File([image.data], fileName(item.prompt, index, items.length > 1) + "." + image.extension, { type: image.data.type });
        }
        entries.push(file || null);
        progress(index + 1);
    }
    const files = entries.filter((file): file is File => !!file);
    const result = files.length && items.length > 1 ? await pack(files, current) : files[0] ?? null;
    return current() ? { result, entries, failed: items.length - files.length } : null;
}
