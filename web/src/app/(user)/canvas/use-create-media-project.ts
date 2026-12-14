"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { nanoid } from "nanoid";

import { assertAccountSession, requireAccountSession } from "@/lib/account-scoped-storage";
import { setMediaBlob } from "@/services/file-storage";
import { setImageBlob } from "@/services/image-storage";
import { DEFAULT_CANVAS_SIDE_PANEL, rehydrateCanvasStore, useCanvasStore } from "./stores/use-canvas-store";
import { CanvasNodeType, type CanvasNodeData } from "./types";
import { fitNodeSize } from "./utils/canvas-node-size";

type MediaItem = { url: string; kind: "image" | "video"; prompt: string; model: string };

function readMediaSize(url: string, kind: MediaItem["kind"]) {
    return new Promise<{ width: number; height: number }>((resolve, reject) => {
        const media = kind === "image" ? new Image() : document.createElement("video");
        const timeout = window.setTimeout(() => reject(new Error("读取作品超时，请重试")), 15000);
        const finish = (width: number, height: number) => {
            window.clearTimeout(timeout);
            if (width && height) resolve({ width, height });
            else reject(new Error("无法读取作品，请检查媒体地址"));
        };
        media.onerror = () => finish(0, 0);
        if (media instanceof HTMLVideoElement) {
            media.preload = "metadata";
            media.onloadedmetadata = () => finish(media.videoWidth, media.videoHeight);
        } else {
            media.onload = () => finish(media.naturalWidth, media.naturalHeight);
        }
        media.src = url;
    });
}

export function useCreateMediaProject() {
    const router = useRouter();
    return useCallback(async ({ url, kind, prompt, model }: MediaItem): Promise<void> => {
        const session = requireAccountSession();
        const source = url.trim();
        if (!source) throw new Error("作品地址为空");
        await rehydrateCanvasStore();
        assertAccountSession(session);
        if (!useCanvasStore.getState().hydrated) throw new Error("画布加载失败，请重试");

        const natural = await readMediaSize(source, kind);
        const { width, height } = fitNodeSize(natural.width, natural.height, 420, 420);
        let content = source;
        let storageKey: string | undefined;
        let blob: Blob | undefined;
        // 临时 URL 不能跨页面刷新复用，按画布现有的本地媒体格式保存。
        if (source.startsWith("blob:") || source.startsWith("data:")) {
            blob = await (await fetch(source)).blob();
            assertAccountSession(session);
            storageKey = kind + ":" + nanoid();
            content = await (kind === "image" ? setImageBlob : setMediaBlob)(storageKey, blob);
        }
        assertAccountSession(session);
        const title = prompt.trim().slice(0, 32) || (kind === "image" ? "图片作品" : "视频作品");
        const node: CanvasNodeData = {
            id: nanoid(),
            type: kind === "image" ? CanvasNodeType.Image : CanvasNodeType.Video,
            title,
            position: { x: -width / 2, y: -height / 2 },
            width,
            height,
            metadata: { content, storageKey, bytes: blob?.size, mimeType: blob?.type, prompt, model, status: "success", naturalWidth: natural.width, naturalHeight: natural.height },
        };
        const viewport = { x: (window.innerWidth - DEFAULT_CANVAS_SIDE_PANEL.width) / 2, y: window.innerHeight / 2, k: 1 };
        const store = useCanvasStore.getState();
        const id = store.importProject({ title, nodes: [node], viewport });
        await store.updateProject(id, {}, { immediate: true });
        assertAccountSession(session);
        router.push("/canvas/" + id);
    }, [router]);
}
