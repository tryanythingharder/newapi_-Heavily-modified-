import { create } from "zustand";
import { persist, type PersistStorage, type StorageValue } from "zustand/middleware";

import { nanoid } from "nanoid";
import { accountScopedKey, assertAccountSession, requireAccountSession } from "@/lib/account-scoped-storage";
import { localForageStorage } from "@/lib/localforage-storage";
import { deleteImagePreviews } from "@/services/image-storage";
import { useUserStore, type AccountSession } from "@/stores/use-user-store";
import type { CanvasBackgroundMode } from "@/lib/canvas-theme";
import type { CanvasAgentConfig, CanvasAssistantSession, CanvasConnection, CanvasNodeData, CanvasPendingAgentRequest, ViewportTransform } from "../types";

export type CanvasSidePanelState = {
    open: boolean;
    width: number;
};

export const DEFAULT_CANVAS_SIDE_PANEL: CanvasSidePanelState = { open: true, width: 280 };
export const DEFAULT_CANVAS_AGENT_PANEL: CanvasSidePanelState = { open: false, width: 464 };

export type CanvasProject = {
    id: string;
    /** 旧项目的同步元数据原样保留，不再用于读写判断。 */
    revision?: number;
    dirty?: boolean;
    title: string;
    createdAt: string;
    updatedAt: string;
    nodes: CanvasNodeData[];
    connections: CanvasConnection[];
    chatSessions: CanvasAssistantSession[];
    activeChatId: string | null;
    agentConfig: CanvasAgentConfig | null;
    autoTitlePending: boolean;
    pendingAgentRequest?: CanvasPendingAgentRequest;
    backgroundMode: CanvasBackgroundMode;
    showImageInfo: boolean;
    viewport: ViewportTransform;
    sidePanel: CanvasSidePanelState;
    agentPanel: CanvasSidePanelState;
};

type CanvasStore = {
    hydrated: boolean;
    projects: CanvasProject[];
    saveConflicts: Record<string, { message: string; deleted?: boolean; currentRevision?: number | null }>;
    resolveProjectConflict: (id: string, action: "reload" | "copy" | "retry") => Promise<void>;
    createProject: (title?: string, options?: { agentConfig?: CanvasAgentConfig; pendingAgentRequest?: CanvasPendingAgentRequest }) => string;
    importProject: (project: Partial<CanvasProject>) => string;
    openProject: (id: string) => CanvasProject | null;
    renameProject: (id: string, title: string) => void;
    deleteProjects: (ids: string[]) => Promise<boolean>;
    updateProject: (id: string, patch: Partial<Pick<CanvasProject, "nodes" | "connections" | "chatSessions" | "activeChatId" | "agentConfig" | "autoTitlePending" | "backgroundMode" | "showImageInfo" | "viewport" | "sidePanel" | "agentPanel" | "pendingAgentRequest">>, options?: { immediate?: boolean }) => Promise<void> | void;
    syncWithRemote: (token: string, syncEnabled: boolean) => Promise<void>;
};

const initialViewport: ViewportTransform = { x: 0, y: 0, k: 1 };
const CANVAS_STORE_KEY = "infinite-canvas:canvas_store";
type PersistedCanvasState = Pick<CanvasStore, "projects"> & { hydrationSession?: AccountSession };
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let queuedPersistState: PersistedCanvasState | null = null;
let applyingCanvasState = false;
let loadedCanvasSession: AccountSession | null = null;
let canvasWriteQueue = Promise.resolve();
let canvasHydration: { session: AccountSession; promise: Promise<void> } | null = null;

function persistCanvasSnapshot(state: PersistedCanvasState, session: AccountSession) {
    const key = accountScopedKey(CANVAS_STORE_KEY, session.accountKey);
    const value = JSON.stringify({ state, version: 0 });
    const next = canvasWriteQueue.then(async () => {
        if (!useUserStore.getState().isAccountSessionCurrent(session)) return;
        await localForageStorage.setItem(key, value);
    });
    canvasWriteQueue = next.catch(() => undefined);
    return next;
}

function persistCurrentProjects(session: AccountSession): Promise<void> {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = null;
    return persistCanvasSnapshot({ projects: useCanvasStore.getState().projects }, session);
}

const canvasStorage: PersistStorage<PersistedCanvasState> = {
    getItem: async (name) => {
        const session = requireAccountSession();
        const storageKey = accountScopedKey(name, session.accountKey);
        const localValue = await localForageStorage.getItem(storageKey);
        assertAccountSession(session);
        const parsed = localValue ? JSON.parse(localValue) as StorageValue<PersistedCanvasState> : null;
        const projects = Array.isArray(parsed?.state?.projects) ? parsed.state.projects : [];
        queuedPersistState = { projects };
        return { state: { projects, hydrationSession: session }, version: 0 };
    },
    setItem: (_name, value) => {
        const session = useUserStore.getState().captureAccountSession();
        if (!session || applyingCanvasState) return;
        const state = value.state;
        if (queuedPersistState?.projects === state.projects) return;
        queuedPersistState = state;
        if (saveTimer) clearTimeout(saveTimer);
        // 作用域与快照在排队时固定，而不是 timer 执行时重新读取账号。
        saveTimer = setTimeout(() => {
            saveTimer = null;
            void persistCanvasSnapshot(state, session).catch(() => undefined);
        }, 400);
    },
    removeItem: (name) => {
        const session = requireAccountSession();
        return localForageStorage.removeItem(accountScopedKey(name, session.accountKey));
    },
};

export async function rehydrateCanvasStore() {
    const session = useUserStore.getState().captureAccountSession();
    if (!session || useUserStore.getState().isAccountSessionCurrent(loadedCanvasSession)) return;
    if (canvasHydration && useUserStore.getState().isAccountSessionCurrent(canvasHydration.session)) return canvasHydration.promise;
    const promise = Promise.resolve(useCanvasStore.persist.rehydrate());
    canvasHydration = { session, promise };
    try {
        await promise;
    } finally {
        if (canvasHydration?.promise === promise) canvasHydration = null;
    }
}

export function resetCanvasStore() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = null;
    queuedPersistState = null;
    loadedCanvasSession = null;
    applyingCanvasState = true;
    try { useCanvasStore.setState({ projects: [], hydrated: false, saveConflicts: {} }); }
    finally { applyingCanvasState = false; }
}

export const useCanvasStore = create<CanvasStore>()(
    persist<CanvasStore, [], [], PersistedCanvasState>(
        (set, get) => ({
            hydrated: false,
            projects: [],
            saveConflicts: {},
            createProject: (title = "未命名画布", options) => {
                requireAccountSession();
                const now = new Date().toISOString();
                const id = nanoid();
                const project: CanvasProject = {
                    id,
                    title,
                    createdAt: now,
                    updatedAt: now,
                    nodes: [],
                    connections: [],
                    chatSessions: [],
                    activeChatId: null,
                    agentConfig: options?.agentConfig || null,
                    autoTitlePending: true,
                    pendingAgentRequest: options?.pendingAgentRequest,
                    backgroundMode: "lines",
                    showImageInfo: false,
                    viewport: initialViewport,
                    sidePanel: DEFAULT_CANVAS_SIDE_PANEL,
                    agentPanel: options?.pendingAgentRequest ? { ...DEFAULT_CANVAS_AGENT_PANEL, open: true } : DEFAULT_CANVAS_AGENT_PANEL,
                };
                set((state) => ({
                    projects: [project, ...state.projects],
                }));
                return id;
            },
            importProject: (source) => {
                requireAccountSession();
                const now = new Date().toISOString();
                const project: CanvasProject = {
                    id: nanoid(),
                    title: source.title || "导入画布",
                    createdAt: source.createdAt || now,
                    updatedAt: now,
                    nodes: source.nodes || [],
                    connections: source.connections || [],
                    chatSessions: (source.chatSessions || []).map((session) => ({ ...session, codexThreadId: undefined, codexServiceId: undefined })),
                    activeChatId: source.activeChatId || null,
                    agentConfig: source.agentConfig || null,
                    autoTitlePending: false,
                    backgroundMode: source.backgroundMode || "lines",
                    showImageInfo: source.showImageInfo || false,
                    viewport: source.viewport || initialViewport,
                    sidePanel: source.sidePanel || DEFAULT_CANVAS_SIDE_PANEL,
                    agentPanel: source.agentPanel || DEFAULT_CANVAS_AGENT_PANEL,
                };
                set((state) => ({
                    projects: [project, ...state.projects],
                }));
                return project.id;
            },
            openProject: (id) =>
                get().projects.find((item) => item.id === id) || null,
            renameProject: (id, title) => {
                requireAccountSession();
                const project = get().projects.find(
                    (item) => item.id === id,
                );
                if (!project) return;
                const nextProject = {
                    ...project,
                    title: title.trim() || project.title,
                    autoTitlePending: false,
                    updatedAt: new Date().toISOString(),
                };
                set((state) => ({
                    projects: state.projects.map((item) =>
                        item.id === id ? nextProject : item,
                    ),
                }));
            },
            deleteProjects: async (ids) => {
                requireAccountSession();
                const targets = get().projects.filter((project) => ids.includes(project.id));
                void deleteImagePreviews(targets.flatMap((project) => project.nodes.map((node) => `canvas-node:${project.id}:${node.id}`)));
                set((state) => ({ projects: state.projects.filter((project) => !ids.includes(project.id)) }));
                return true;
            },
            updateProject: (id, patch, options) => {
                const session = requireAccountSession();
                const project = get().projects.find((item) => item.id === id);
                if (!project) return;
                const nextProject = { ...project, ...patch, updatedAt: new Date().toISOString() };
                set((state) => ({ projects: state.projects.map((item) => item.id === id ? nextProject : item) }));
                if (options?.immediate) return persistCurrentProjects(session);
            },
            // 旧素材迁移和冲突提示组件仍引用这两个入口，均不得访问远端。
            syncWithRemote: async () => {},
            resolveProjectConflict: async () => { throw new Error("画布仅保存在本机"); },
        }),
        {
            name: CANVAS_STORE_KEY,
            storage: canvasStorage,
            skipHydration: true,
            partialize: (state) => ({ projects: state.projects }),
            merge: (persisted, current) => {
                const snapshot = persisted as PersistedCanvasState | undefined;
                if (!snapshot?.hydrationSession || !useUserStore.getState().isAccountSessionCurrent(snapshot.hydrationSession)) return current;
                loadedCanvasSession = snapshot.hydrationSession;
                return { ...current, projects: snapshot.projects, hydrated: true };
            },
        },
    ),
);

useUserStore.subscribe((state, previous) => {
    if (state.identityRevision !== previous.identityRevision) resetCanvasStore();
});
