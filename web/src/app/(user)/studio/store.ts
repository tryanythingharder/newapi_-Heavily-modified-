"use client";

import { createContext, useContext, useEffect, useRef } from "react";
import { createStore, useStore } from "zustand";

export type MediaKind = "image" | "video";
export type StudioMode = MediaKind | "canvas";
export type StudioMedia = { url: string; storageKey?: string; width?: number; height?: number; mimeType?: string };
export type StudioDraft = { prompt: string; image?: StudioMedia; retryId?: string; reuseId?: string; mask?: boolean };
export type StudioItem = StudioMedia & {
    id: string; kind: MediaKind; prompt: string; model: string; createdAt: number; status: string;
    batchId?: string; parentId?: string; size?: string; quality?: string; seconds?: number | string; resolution?: string;
    error?: string; logId?: string; projectId?: string; assetId?: string; collection?: string;
};
type Log = {
    batchId?: string; parentId?: string; size?: string; quality?: string; seconds?: number | string; resolution?: string;
    id: string; createdAt: number; status: string; prompt: string; model: string; error?: string; errors?: string[];
    images?: (Omit<StudioMedia, "url"> & { id: string; dataUrl: string })[];
    video?: StudioMedia;
};

export function worksFromLogs(kind: MediaKind, logs: Log[]): StudioItem[] {
    return logs.flatMap((log) => {
        const base = { id: kind + ":" + log.id, logId: log.id, kind, prompt: log.prompt, model: log.model, createdAt: log.createdAt,
            batchId: log.batchId, parentId: log.parentId, size: log.size, quality: log.quality, seconds: log.seconds, resolution: log.resolution,
            status: log.status, error: log.error || log.errors?.[0], url: "" };
        if (kind === "image" && log.images?.length) return log.images.map((image) => ({...base, ...image, url: image.dataUrl, id: base.id + ":" + image.id}));
        return [{...base, ...log.video, id: base.id}];
    });
}

type State = {
    image: StudioItem[]; video: StudioItem[];
    draft?: { kind: MediaKind; value: StudioDraft };
};
// Each mounted studio belongs to exactly one account session. No media is stored in a global singleton.
export const createStudio = (draft?: { kind: MediaKind; value: StudioDraft }) => createStore<State>(() => ({ image: [], video: [], draft }));
export const StudioContext = createContext<ReturnType<typeof createStudio> | null>(null);
export function useStudioLogs(kind: MediaKind, logs: Log[]) {
    const store = useContext(StudioContext);
    useEffect(() => {
        if (store) store.setState({ [kind]: worksFromLogs(kind, logs) });
    }, [store, kind, logs]);
}
const inactive = createStudio();
export function useStudioInput(kind: MediaKind, consume: (draft: StudioDraft) => void) {
    const store = useContext(StudioContext) ?? inactive;
    const draft = useStore(store, (state) => state.draft);
    const callback = useRef(consume);
    useEffect(() => { callback.current = consume; });
    useEffect(() => {
        if (draft?.kind !== kind || store.getState().draft !== draft) return;
        store.setState({draft: undefined});
        callback.current(draft.value);
    }, [draft, kind, store]);
}
