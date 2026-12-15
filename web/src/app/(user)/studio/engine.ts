"use client";

import localforage from "localforage";
import { nanoid } from "nanoid";
import { useCallback, useMemo, useRef, useState } from "react";

import { createPageHistoryStorage, usePageHistoryScope } from "@/components/workflows/page-history-storage";
import { batchCanvasImageTaskStatus, createCanvasImageTask, type CanvasImageTask } from "@/services/api/image";
import { createVideoGenerationTask, pollCreatedVideoGenerationTask } from "@/services/api/video";
import { uploadImage } from "@/services/image-storage";
import { useConfigStore, useEffectiveConfig } from "@/stores/use-config-store";
import type { ReferenceImage } from "@/types/image";
import type { MediaKind } from "./store";

const imageDriver = localforage.createInstance({ name: "infinite-canvas", storeName: "image_generation_logs" });
const videoDriver = localforage.createInstance({ name: "infinite-canvas", storeName: "video_generation_logs" });

export type GenResult = { id: string; kind: MediaKind; url: string; prompt: string; model: string; createdAt: number; logId: string };
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const DONE = ["completed", "complete", "done", "succeeded", "success"];
const FAILED = ["failed", "failure", "error", "cancelled", "canceled"];

export function useGenerator(kind: MediaKind) {
    const { session, active } = usePageHistoryScope();
    const config = useConfigStore((state) => state.config);
    const effective = useEffectiveConfig();
    const [busy, setBusy] = useState(false);
    const [progress, setProgress] = useState(0);
    const [error, setError] = useState("");
    const [results, setResults] = useState<GenResult[]>([]);
    const mounted = useRef(true);
    const imageLogs = useMemo(() => createPageHistoryStorage(imageDriver, session.accountKey, active), [session, active]);
    const videoLogs = useMemo(() => createPageHistoryStorage(videoDriver, session.accountKey, active), [session, active]);

    const submit = useCallback(async (prompt: string, references: ReferenceImage[] = []) => {
        const text = prompt.trim();
        if (!text || busy) return null;
        setBusy(true); setError(""); setProgress(0);
        try {
            if (kind === "image") {
                const cfg = { ...effective, model: effective.imageModel || effective.model, count: "1" };
                const logId = nanoid();
                let task: CanvasImageTask = await createCanvasImageTask(cfg, text, references, { source: "image-workbench", sourceId: logId });
                const started = Date.now();
                while (active() && Date.now() - started < 8 * 60 * 1000) {
                    const status = (task.status || "").toLowerCase();
                    const urls = [...new Set([...(task.image_urls || []), task.image_url || task.url || ""].filter(Boolean))];
                    if (DONE.includes(status) && urls.length) {
                        const images = await Promise.all(urls.map(async (url) => {
                            const stored = await uploadImage(url, { localOnly: true }).catch(() => null);
                            return { id: nanoid(), dataUrl: stored?.storageKey ? "" : (stored?.url || url), storageKey: stored?.storageKey,
                                width: stored?.width || 0, height: stored?.height || 0, bytes: stored?.bytes || 0, mimeType: stored?.mimeType || "image/png", durationMs: Date.now() - started };
                        }));
                        const now = Date.now();
                        const log = {
                            id: logId, createdAt: now, title: "创作台 · " + text.slice(0, 18), prompt: text, time: new Date(now).toLocaleString(), model: cfg.model,
                            config: { channelMode: cfg.channelMode, model: cfg.model, imageModel: cfg.imageModel, activeChannelId: cfg.activeChannelId, imageChannelId: cfg.imageChannelId,
                                quality: cfg.quality, size: cfg.size, count: "1", apiMode: cfg.apiMode, streamImages: false, streamPartialImages: false, responseFormatB64Json: false, codexCli: false },
                            references: [], durationMs: Date.now() - started, successCount: images.length, failCount: 0, imageCount: images.length,
                            size: cfg.size || "auto", quality: cfg.quality || "auto", status: "成功", images, thumbnails: [], errors: [], categoryIds: [],
                            task: { ...task, url: undefined, image_url: undefined, image_urls: undefined, storageKey: images[0]?.storageKey },
                        };
                        if (active()) await imageLogs.setItem(log.id, log);
                        if (!mounted.current) return null;
                        const added = images.map((image, index) => ({ id: logId + ":" + image.id, kind, url: image.dataUrl || image.storageKey || urls[index], prompt: text, model: cfg.model, createdAt: now, logId }));
                        setResults((value) => [...added, ...value].slice(0, 24));
                        return added[0] || null;
                    }
                    if (FAILED.includes(status)) throw new Error(typeof task.error === "string" ? task.error : task.error?.message || "生成失败");
                    await sleep(4000);
                    if (!active()) return null;
                    const [next] = await batchCanvasImageTaskStatus(cfg, [task], undefined).catch(() => [task]);
                    task = next || task;
                    if (mounted.current) setProgress(task.progress || 0);
                }
                throw new Error("等待超时，请到作品库确认结果，避免重复提交");
            }
            const cfg = { ...effective, model: effective.videoModel, activeChannelId: effective.videoChannelId || effective.activeChannelId, size: effective.videoSize };
            const logId = nanoid();
            const created = await createVideoGenerationTask(cfg, text, { references }, (p) => { if (mounted.current) setProgress(p); });
            const final = await pollCreatedVideoGenerationTask(cfg, created.task, { startedAt: created.startedAt, requestBody: created.requestBody, onProgress: (p) => { if (mounted.current) setProgress(p); } });
            const url = final.url || final.task?.video_url || final.task?.url || "";
            if (!url) throw new Error(final.task?.error?.message || "视频接口没有返回结果");
            const now = Date.now();
            const log = { id: logId, createdAt: now, title: "创作台 · " + text.slice(0, 18), prompt: text, time: new Date(now).toLocaleString(), model: cfg.model,
                config: { channelMode: cfg.channelMode, model: cfg.model, videoModel: cfg.videoModel, activeChannelId: cfg.activeChannelId, videoChannelId: cfg.videoChannelId, size: cfg.videoSize, vquality: cfg.vquality, videoSeconds: cfg.videoSeconds },
                references: [], firstFrame: null, lastFrame: null, videoReferences: [], audioReferences: [], durationMs: Date.now() - created.startedAt,
                size: cfg.videoSize, resolution: cfg.vquality, seconds: cfg.videoSeconds, status: "成功", video: { url, storageKey: final.task?.storageKey, mimeType: final.mimeType || "video/mp4" }, task: final.task, thumbnails: [], errors: [], categoryIds: [] };
            if (active()) await videoLogs.setItem(log.id, log);
            if (!mounted.current) return null;
            const added = { id: logId + ":video", kind, url, prompt: text, model: cfg.model, createdAt: now, logId };
            setResults((value) => [added, ...value].slice(0, 24));
            return added;
        } catch (cause) {
            if (mounted.current) setError(cause instanceof Error ? cause.message : "生成失败");
            return null;
        } finally {
            if (mounted.current) { setBusy(false); setProgress(0); }
        }
    }, [active, busy, effective, imageLogs, kind, videoLogs]);

    return { busy, progress, error, results, submit, config, effective };
}
