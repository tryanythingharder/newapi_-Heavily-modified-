"use client";

import { useCallback, useEffect, useRef } from "react";
import { nanoid } from "nanoid";
import { readWorkRecord, type LibraryItem } from "@/app/(user)/studio/works-library";
import { requireAccountSession } from "@/lib/account-scoped-storage";
import { withBasePath } from "@/lib/base-path";
import { verifiedImage } from "@/lib/studio-download";
import { getMediaBlob } from "@/services/file-storage";
import { getImageBlob } from "@/services/image-storage";
import { useUserStore, type AccountSession } from "@/stores/use-user-store";

type MediaItem = Pick<LibraryItem, "id" | "kind" | "logId">;
const manualImport = "当前预览无法直接转入主站画布。请先下载所选作品，再打开主站画布，新建本机项目并手动导入图片或视频。";
const errors: Record<string, string> = {
    invalid: "作品格式无效或媒体损坏，请检查所选图片和视频。",
    size: "作品不能为空，单项最多 200 MB，合计最多 512 MB，请分批选择。",
    session: "登录状态已变化或画布不可用，请重新打开创作台。",
    busy: "作品正在转入，请稍后再试。",
    timeout: "作品转入超时，请检查本机画布的项目列表后重试。",
    storage: "作品转入失败，请检查本机存储空间和权限。",
    cleanup: "作品转入失败，部分临时文件未能清理，请检查本机存储权限。",
};

function trustedHost() {
    try {
        const host = window.parent;
        if (host !== window && host.location.origin === window.location.origin && /^\/(infinite-canvas|playground-canvas)\/?$/.test(host.location.pathname)) return host;
    } catch {
        /* 跨域预览不能读取父窗口。 */
    }
    return null;
}

// 只按当前账户日志中的精确作品读取，调用方的预览 URL 和存储键可能已失效或来自上个会话。
async function selectedMedia(sources: MediaItem[], session: AccountSession, signal: AbortSignal) {
    const active = () => !signal.aborted && useUserStore.getState().isAccountSessionCurrent(session);
    const items = [];
    let total = 0;
    for (const item of sources) {
        const work = await readWorkRecord(item.id, session.accountKey, active, item.logId);
        if (!active()) throw new Error(errors.session);
        if (!work || work.id !== item.id || work.kind !== item.kind || !["成功", "部分成功"].includes(work.status)) throw new Error("当前账号中找不到已完成的所选作品，请刷新后重试。");
        const key = work.storageKey;
        const read = work.kind === "image" ? getImageBlob : getMediaBlob;
        let blob = key ? await read(key) : null;
        if (!active()) throw new Error(errors.session);
        if (!blob) {
            let url = work.url || "";
            if (key && /^server:[a-zA-Z0-9_-]+$/.test(key)) url = withBasePath("/api/files/" + key.slice(7) + "/content");
            else if (!url.startsWith("blob:" + window.location.origin + "/") && !url.startsWith("data:" + work.kind + "/")) throw new Error("无法读取所选作品的本机原件，请下载后手动导入。");
            const response = await fetch(url, { signal, credentials: "same-origin", redirect: "error" });
            if (!response.ok) throw new Error("无法读取所选作品，请稍后重试。");
            if (Number(response.headers.get("content-length")) > 200 * 1024 * 1024) throw new Error(errors.size);
            blob = await response.blob();
        }
        if (!active()) throw new Error(errors.session);
        if (!(blob instanceof Blob)) throw new Error(errors.invalid);
        total += blob.size;
        if (!blob.size || blob.size > 200 * 1024 * 1024 || total > 512 * 1024 * 1024) throw new Error(errors.size);
        let name: string;
        if (work.kind === "image") {
            if (blob.type && blob.type !== "application/octet-stream" && !blob.type.startsWith("image/")) throw new Error(errors.invalid);
            const verified = await verifiedImage(blob).catch(() => null);
            if (!verified) throw new Error(errors.invalid);
            blob = verified.data;
            name = "图片作品." + verified.extension;
        } else {
            if (!["video/mp4", "video/webm", "video/quicktime"].includes(blob.type)) throw new Error(errors.invalid);
            name = "视频作品." + (blob.type === "video/quicktime" ? "mov" : blob.type.slice(6));
        }
        if (!active()) throw new Error(errors.session);
        items.push({ workId: work.id, name, kind: work.kind, mimeType: blob.type, blob, prompt: (work.prompt || "").trim().slice(0, 128) });
    }
    return items;
}

/** Hand selected works to the native local-only canvas through a trusted same-origin host. */
export function useCreateMediaProject() {
    const pending = useRef<AbortController | null>(null);
    useEffect(() => () => pending.current?.abort(new Error("已离开创作台，本次转入已取消。")), []);
    return useCallback(async (input: MediaItem | MediaItem[]): Promise<void> => {
        const host = trustedHost();
        const user = useUserStore.getState();
        if (!host || user.runtimeMode !== "embedded") throw new Error(manualImport);
        if (pending.current) throw new Error(errors.busy);
        const session = requireAccountSession();
        const sources = Array.isArray(input) ? input : [input];
        if (!sources.length || sources.length > 12) throw new Error("单次可转入 1 至 12 项作品，请分批选择。");
        if (sources.some((item) => !item?.id || (item.kind !== "image" && item.kind !== "video")) || new Set(sources.map((item) => item.id)).size !== sources.length) throw new Error(errors.invalid);
        const controller = new AbortController();
        pending.current = controller;
        const requestId = nanoid();
        const userId = user.gatewayUserId;
        const expiresAt = Date.now() + 45_000;
        const origin = window.location.origin;
        let posted = false;
        const timeout = () => controller.abort(new Error(errors.timeout));
        const timer = window.setTimeout(timeout, 45_000);
        const unsubscribe = useUserStore.subscribe((state) => {
            if (!state.isAccountSessionCurrent(session)) controller.abort(new Error(errors.session));
        });
        let onMessage: ((event: MessageEvent) => void) | undefined;
        try {
            await new Promise<void>((resolve, reject) => {
                controller.signal.addEventListener("abort", () => reject(controller.signal.reason), { once: true });
                onMessage = (event) => {
                    if (event.source !== host || event.origin !== origin) return;
                    const data = event.data;
                    if (data?.type !== "new-api:canvas-import-result" || data.requestId !== requestId) return;
                    if (Date.now() >= expiresAt) return timeout();
                    if (trustedHost() !== host || !useUserStore.getState().isAccountSessionCurrent(session)) return reject(new Error(errors.session));
                    if (data.ok === true && typeof data.projectId === "string" && /^local_[a-zA-Z0-9_-]{1,59}$/.test(data.projectId)) resolve();
                    else reject(new Error(Object.hasOwn(errors, data.code) ? errors[data.code] : "作品转入失败，请重试。"));
                };
                const listener = onMessage;
                void selectedMedia(sources, session, controller.signal)
                    .then((items) => {
                        if (controller.signal.aborted) return;
                        if (Date.now() >= expiresAt) return timeout();
                        if (trustedHost() !== host) throw new Error(manualImport);
                        window.addEventListener("message", listener);
                        posted = true;
                        host.postMessage({ type: "canvas:import-works", requestId, userId, expiresAt, items }, origin);
                    })
                    .catch(reject);
            });
        } finally {
            pending.current = null;
            unsubscribe();
            window.clearTimeout(timer);
            if (onMessage) window.removeEventListener("message", onMessage);
            if (posted && controller.signal.aborted) host.postMessage({ type: "canvas:cancel-import", requestId, userId }, origin);
        }
    }, []);
}
