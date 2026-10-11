"use client";

import { create } from "zustand";
import { persist, type PersistStorage, type StorageValue } from "zustand/middleware";

import { nanoid } from "nanoid";
import { accountScopedKey, assertAccountSession, requireAccountSession, storageKeyBelongsToAccount } from "@/lib/account-scoped-storage";
import { localForageStorage } from "@/lib/localforage-storage";
import { cleanupUnusedImages, resolveImageUrl, uploadImage } from "@/services/image-storage";
import { cleanupUnusedMedia, resolveMediaUrl } from "@/services/file-storage";
import { fetchUserAssetData, syncUserAssetData } from "@/services/api/user-config";
import { useUserStore, type AccountSession } from "@/stores/use-user-store";

export type AssetKind = "text" | "image" | "video" | "audio";
export type TextAsset = AssetBase<"text"> & { data: { content: string } };
export type ImageAsset = AssetBase<"image"> & { data: { dataUrl: string; storageKey?: string; width: number; height: number; bytes: number; mimeType: string } };
export type VideoAsset = AssetBase<"video"> & { data: { url: string; storageKey?: string; width: number; height: number; bytes: number; mimeType: string } };
export type AudioAsset = AssetBase<"audio"> & { data: { url: string; storageKey?: string; bytes?: number; mimeType: string; durationMs?: number } };
export type Asset = TextAsset | ImageAsset | VideoAsset | AudioAsset;

type AssetBase<T extends AssetKind> = {
    id: string;
    kind: T;
    title: string;
    coverUrl: string;
    tags: string[];
    category?: string;
    source?: string;
    createdAt: string;
    updatedAt: string;
    metadata?: Record<string, unknown>;
};

type AssetStore = {
    assets: Asset[];
    addAsset: (asset: Omit<Asset, "id" | "createdAt" | "updatedAt">) => string;
    updateAsset: (id: string, patch: Partial<Omit<Asset, "id" | "createdAt">>) => void;
    removeAsset: (id: string) => void;
    hydrateAccountAssets: (token: string, syncEnabled?: boolean) => Promise<void>;
    syncAccountAssets: (token: string) => Promise<void>;
    stopAccountAssetSync: () => void;
    cleanupImages: (extra?: unknown, storageKeys?: ReadonlyMap<string, string>, ownerToken?: string) => void;
};

const ASSET_STORE_KEY = "infinite-canvas:asset_store";
let activeAssetSyncToken = "";
let activeAssetSession: AccountSession | null = null;
let accountAssetSyncEnabled = false;
let isHydratingAccountAssets = false;
let applyingAssetState = false;
let loadedAssetSession: AccountSession | null = null;
let assetHydration: { session: AccountSession; promise: Promise<void> } | null = null;
let assetWriteQueue = Promise.resolve();
let assetSyncQueue = Promise.resolve();
let syncTimer: ReturnType<typeof setTimeout> | null = null;

type AssetSnapshot = { assets: Asset[] };

async function resolveStoredAsset(asset: Asset, session: AccountSession): Promise<Asset> {
    assertAccountSession(session);
    if (asset.kind === "video" && asset.data.storageKey) return { ...asset, data: { ...asset.data, url: await resolveMediaUrl(asset.data.storageKey, asset.data.url) } };
    if (asset.kind === "audio" && asset.data.storageKey) return { ...asset, data: { ...asset.data, url: await resolveMediaUrl(asset.data.storageKey, asset.data.url) } };
    if (asset.kind !== "image") return asset;
    if (asset.data.storageKey)
        return {
            ...asset,
            coverUrl: asset.coverUrl.startsWith("blob:") ? await resolveImageUrl(asset.data.storageKey, asset.coverUrl) : asset.coverUrl,
            data: { ...asset.data, dataUrl: await resolveImageUrl(asset.data.storageKey, asset.data.dataUrl) },
        };
    if (!asset.data.dataUrl.startsWith("data:image/")) return asset;
    const image = await uploadImage(asset.data.dataUrl, { localOnly: true });
    assertAccountSession(session);
    return { ...asset, coverUrl: asset.coverUrl.startsWith("data:image/") ? image.url : asset.coverUrl, data: { ...asset.data, dataUrl: image.url, storageKey: image.storageKey, bytes: image.bytes, mimeType: image.mimeType } };
}

const assetStorage: PersistStorage<AssetStore> = {
    getItem: async (name) => {
        const session = requireAccountSession();
        const value = await localForageStorage.getItem(accountScopedKey(name, session.accountKey));
        assertAccountSession(session);
        const parsed = value ? JSON.parse(value) as StorageValue<AssetSnapshot> : null;
        const assets = await Promise.all((Array.isArray(parsed?.state?.assets) ? parsed.state.assets : []).map((asset) => resolveStoredAsset(asset, session)));
        assertAccountSession(session);
        return { state: { assets, hydrationSession: session }, version: 0 } as unknown as StorageValue<AssetStore>;
    },
    setItem: (name, value) => {
        const session = useUserStore.getState().captureAccountSession();
        if (!session || applyingAssetState) return;
        const key = accountScopedKey(name, session.accountKey);
        const serialized = JSON.stringify(value);
        const next = assetWriteQueue.then(async () => {
            if (!useUserStore.getState().isAccountSessionCurrent(session)) return;
            await localForageStorage.setItem(key, serialized);
        });
        assetWriteQueue = next.catch(() => undefined);
        return next;
    },
    removeItem: (name) => {
        const session = requireAccountSession();
        return localForageStorage.removeItem(accountScopedKey(name, session.accountKey));
    },
};

export const useAssetStore = create<AssetStore>()(
    persist(
        (set, get) => ({
            assets: [],
            addAsset: (asset) => {
                requireAccountSession();
                const now = new Date().toISOString();
                const id = nanoid();
                set((state) => ({ assets: [{ ...asset, id, createdAt: now, updatedAt: now } as Asset, ...state.assets] }));
                scheduleAssetSync(get);
                return id;
            },
            updateAsset: (id, patch) => {
                requireAccountSession();
                set((state) => ({ assets: state.assets.map((asset) => asset.id === id ? { ...asset, ...patch, updatedAt: new Date().toISOString() } as Asset : asset) }));
                scheduleAssetSync(get);
            },
            removeAsset: (id) => {
                requireAccountSession();
                const removed = get().assets.find((asset) => asset.id === id);
                set((state) => ({ assets: state.assets.filter((asset) => asset.id !== id) }));
                scheduleAssetSync(get);
                if (removed && removed.kind !== "text" && removed.data.storageKey) {
                    get().cleanupImages(undefined, new Map([[removed.data.storageKey, removed.data.storageKey]]));
                }
            },
            hydrateAccountAssets: async (token, syncEnabled = false) => {
                const session = useUserStore.getState().captureAccountSession();
                if (!session || !token || token !== useUserStore.getState().token) return;
                activeAssetSyncToken = token;
                activeAssetSession = session;
                accountAssetSyncEnabled = syncEnabled;
                isHydratingAccountAssets = true;
                try {
                    const remote = await fetchUserAssetData<AssetSnapshot>(token);
                    assertAccountSession(session);
                    const remoteAssets = await Promise.all((Array.isArray(remote?.assets) ? remote.assets : []).map((asset) => resolveStoredAsset(asset, session)));
                    assertAccountSession(session);
                    if (syncEnabled) set({ assets: remoteAssets });
                    else if (!get().assets.length) set({ assets: remoteAssets });
                } finally {
                    if (useUserStore.getState().isAccountSessionCurrent(session)) isHydratingAccountAssets = false;
                }
            },
            syncAccountAssets: async (token) => {
                const session = useUserStore.getState().captureAccountSession();
                if (!session || !token || token !== useUserStore.getState().token || !accountAssetSyncEnabled) return;
                const assets = get().assets;
                const next = assetSyncQueue.then(async () => {
                    if (!useUserStore.getState().isAccountSessionCurrent(session) || !accountAssetSyncEnabled) return;
                    await syncUserAssetData(token, { assets });
                });
                assetSyncQueue = next.catch(() => undefined);
                await next;
            },
            stopAccountAssetSync: () => {
                activeAssetSyncToken = "";
                activeAssetSession = null;
                accountAssetSyncEnabled = false;
                isHydratingAccountAssets = false;
                if (syncTimer) clearTimeout(syncTimer);
                syncTimer = null;
            },
            cleanupImages: (extra, storageKeys, ownerToken) => {
                const session = useUserStore.getState().captureAccountSession();
                if (!session || ownerToken !== undefined && ownerToken !== useUserStore.getState().token) return;
                setTimeout(() => {
                    void (async () => {
                        const [{ useCanvasStore }, { loadLocalAgentSkills, useAgentSkillStore }, { default: localforage }] = await Promise.all([
                            import("@/app/(user)/canvas/stores/use-canvas-store"), import("@/stores/use-agent-skill-store"), import("localforage"),
                        ]);
                        assertAccountSession(session);
                        const logs: unknown[] = [];
                        for (const storeName of ["image_generation_logs", "video_generation_logs"]) {
                            await localforage.createInstance({ name: "infinite-canvas", storeName }).iterate((log: unknown, key) => {
                                if (storageKeyBelongsToAccount(key, session.accountKey)) logs.push(log);
                            });
                        }
                        assertAccountSession(session);
                        await useAgentSkillStore.getState().loadSkills();
                        const localSkills = await loadLocalAgentSkills();
                        assertAccountSession(session);
                        const skills = useAgentSkillStore.getState();
                        const used = { assets: get().assets, projects: useCanvasStore.getState().projects, skills: [...skills.systemSkills, ...skills.userSkills, ...localSkills], extra, logs };
                        await cleanupUnusedImages(used, storageKeys, ownerToken);
                        assertAccountSession(session);
                        await cleanupUnusedMedia(used);
                    })().catch(() => undefined); // 引用扫描失败时保留资料，不冒险删除。
                }, 0);
            },
        }),
        {
            name: ASSET_STORE_KEY,
            storage: assetStorage,
            skipHydration: true,
            partialize: (state) => ({ assets: state.assets }) as StorageValue<AssetStore>["state"],
            merge: (persisted, current) => {
                const snapshot = persisted as (AssetSnapshot & { hydrationSession: AccountSession }) | undefined;
                if (!snapshot || !useUserStore.getState().isAccountSessionCurrent(snapshot.hydrationSession)) return current;
                loadedAssetSession = snapshot.hydrationSession;
                return { ...current, assets: snapshot.assets };
            },
        },
    ),
);

export async function rehydrateAssetStore() {
    const session = useUserStore.getState().captureAccountSession();
    if (!session || useUserStore.getState().isAccountSessionCurrent(loadedAssetSession)) return;
    if (assetHydration && useUserStore.getState().isAccountSessionCurrent(assetHydration.session)) return assetHydration.promise;
    const promise = Promise.resolve(useAssetStore.persist.rehydrate());
    assetHydration = { session, promise };
    try { await promise; }
    finally { if (assetHydration?.promise === promise) assetHydration = null; }
}

export function resetAssetStore() {
    useAssetStore.getState().stopAccountAssetSync();
    loadedAssetSession = null;
    applyingAssetState = true;
    try { useAssetStore.setState({ assets: [] }); }
    finally { applyingAssetState = false; }
}

useUserStore.subscribe((state, previous) => {
    if (state.identityRevision !== previous.identityRevision) resetAssetStore();
});

function scheduleAssetSync(get: () => AssetStore) {
    const session = activeAssetSession;
    const token = activeAssetSyncToken;
    if (isHydratingAccountAssets || !token || !accountAssetSyncEnabled || !useUserStore.getState().isAccountSessionCurrent(session)) return;
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
        syncTimer = null;
        if (!useUserStore.getState().isAccountSessionCurrent(session)) return;
        void get().syncAccountAssets(token).catch(() => undefined);
    }, 600);
}

export function mergeAssets(remoteAssets: Asset[], localAssets: Asset[]) {
    const records = new Map<string, Asset>();
    [...localAssets, ...remoteAssets].forEach((asset) => {
        const previous = records.get(asset.id);
        if (!previous || Date.parse(asset.updatedAt || "") >= Date.parse(previous.updatedAt || "")) {
            records.set(asset.id, asset);
        }
    });
    return Array.from(records.values()).sort((a, b) => Date.parse(b.updatedAt || "") - Date.parse(a.updatedAt || ""));
}
