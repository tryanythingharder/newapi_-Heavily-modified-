import { create } from "zustand";
import { persist, type PersistStorage, type StorageValue } from "zustand/middleware";

import { nanoid } from "nanoid";
import { accountScopedKey, assertAccountSession, requireAccountSession } from "@/lib/account-scoped-storage";
import { localForageStorage } from "@/lib/localforage-storage";
import { deleteImagePreviews } from "@/services/image-storage";
import { listCanvasProjects, saveCanvasProject, syncCanvasProjects } from "@/services/api/canvas-tasks";
import { fetchUserConfig } from "@/services/api/user-config";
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
    createProject: (title?: string, options?: { agentConfig?: CanvasAgentConfig; pendingAgentRequest?: CanvasPendingAgentRequest }) => string;
    importProject: (project: Partial<CanvasProject>) => string;
    openProject: (id: string) => CanvasProject | null;
    renameProject: (id: string, title: string) => void;
    deleteProjects: (ids: string[]) => void;
    updateProject: (id: string, patch: Partial<Pick<CanvasProject, "nodes" | "connections" | "chatSessions" | "activeChatId" | "agentConfig" | "autoTitlePending" | "backgroundMode" | "showImageInfo" | "viewport" | "sidePanel" | "agentPanel" | "pendingAgentRequest">>, options?: { immediate?: boolean }) => Promise<void> | void;
    syncWithRemote: (token: string, syncEnabled: boolean) => Promise<void>;
    setSyncEnabled: (enabled: boolean) => void;
};

const initialViewport: ViewportTransform = { x: 0, y: 0, k: 1 };
const CANVAS_STORE_KEY = "infinite-canvas:canvas_store";
type PersistedCanvasState = Pick<CanvasStore, "projects">;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let queuedPersistState: PersistedCanvasState | null = null;
let accountCanvasSyncEnabled = false;
let applyingCanvasState = false;
let loadedCanvasSession: AccountSession | null = null;
let canvasWriteQueue = Promise.resolve();
let canvasHydration: { session: AccountSession; promise: Promise<void> } | null = null;
const projectSaveTimers = new Map<string, ReturnType<typeof setTimeout>>();
// 每个项目只保留最新一次待写内容；正在进行的写入按项目去重，避免自动保存
// 请求互相重叠把界面卡住。
const pendingProjectSaves = new Map<string, { token: string; project: CanvasProject; session: AccountSession }>();
const savingProjects = new Map<string, Promise<void>>();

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

async function flushProjectSave(id: string): Promise<void> {
    if (projectSaveTimers.has(id)) return;
    const inflight = savingProjects.get(id);
    if (inflight) return inflight;
    const pending = pendingProjectSaves.get(id);
    pendingProjectSaves.delete(id);
    if (!pending || !accountCanvasSyncEnabled) return;
    if (!useUserStore.getState().isAccountSessionCurrent(pending.session)) return;
    if (useUserStore.getState().token !== pending.token) return;

    const write = saveCanvasProject(pending.token, pending.project)
        .then(() => undefined, () => undefined)
        .finally(() => savingProjects.delete(id));
    savingProjects.set(id, write);
    await write;
    void flushProjectSave(id);
}

function queueProjectSave(project: CanvasProject, immediate = false, session = requireAccountSession()): Promise<void> | void {
    const token = useUserStore.getState().token;
    const previous = projectSaveTimers.get(project.id);
    if (previous) clearTimeout(previous);
    projectSaveTimers.delete(project.id);
    if (!token || !accountCanvasSyncEnabled) {
        pendingProjectSaves.delete(project.id);
        return;
    }
    pendingProjectSaves.set(project.id, { token, project, session });
    if (immediate) {
        // 立即保存要等正在进行的写入结束，否则最新内容会留在 pending 里。
        return (async () => {
            const inflight = savingProjects.get(project.id);
            if (inflight) await inflight;
            await flushProjectSave(project.id);
        })();
    }
    projectSaveTimers.set(
        project.id,
        setTimeout(() => {
            projectSaveTimers.delete(project.id);
            void flushProjectSave(project.id);
        }, 400),
    );
}

function cancelProjectSaves(ids: string[]) {
    ids.forEach((id) => {
        pendingProjectSaves.delete(id);
        const timer = projectSaveTimers.get(id);
        if (timer !== undefined) clearTimeout(timer);
        projectSaveTimers.delete(id);
    });
}

async function reconcileCanvasProjects(token: string, remoteProjects: CanvasProject[], localProjects: CanvasProject[], session: AccountSession) {
    assertAccountSession(session);
    const remoteById = new Map(remoteProjects.map((project) => [project.id, project]));
    const missingProjects = localProjects.filter((project) => !remoteById.has(project.id));
    const existingLocalProjects = localProjects.filter((project) => remoteById.has(project.id));
    const projects = missingProjects.length
        ? await syncCanvasProjects(token, missingProjects)
            .then((synced) => mergeCanvasProjects(synced, existingLocalProjects))
            .catch(() => mergeCanvasProjects(remoteProjects, localProjects))
        : mergeCanvasProjects(remoteProjects, existingLocalProjects);
    assertAccountSession(session);
    localProjects.forEach((project) => {
        const remote = remoteById.get(project.id);
        if (remote && Date.parse(project.updatedAt || "") > Date.parse(remote.updatedAt || "")) queueProjectSave(project, false, session);
    });
    return projects;
}

const canvasStorage: PersistStorage<CanvasStore> = {
    getItem: async (name) => {
        const session = requireAccountSession();
        const storageKey = accountScopedKey(name, session.accountKey);
        const token = useUserStore.getState().token;
        const localValue = await localForageStorage.getItem(storageKey);
        assertAccountSession(session);
        const parsed = localValue ? JSON.parse(localValue) as StorageValue<PersistedCanvasState> : null;
        const localProjects = Array.isArray(parsed?.state?.projects) ? parsed.state.projects : [];
        let projects = localProjects;
        if (token) {
            try {
                const [config, remoteProjects] = await Promise.all([fetchUserConfig(token), listCanvasProjects(token)]);
                assertAccountSession(session);
                accountCanvasSyncEnabled = config.syncCapabilities?.userData === true;
                if (accountCanvasSyncEnabled) projects = await reconcileCanvasProjects(token, remoteProjects, localProjects, session);
                else if (!localProjects.length) projects = remoteProjects;
                assertAccountSession(session);
                await persistCanvasSnapshot({ projects }, session);
            } catch {
                // 临时失败保留该账号的本地作品，不清空、也不导入全局资料。
            }
        }
        assertAccountSession(session);
        queuedPersistState = { projects };
        return { state: { projects, hydrationSession: session }, version: 0 } as unknown as StorageValue<CanvasStore>;
    },
    setItem: (_name, value) => {
        const session = useUserStore.getState().captureAccountSession();
        if (!session || applyingCanvasState) return;
        const state = value.state as PersistedCanvasState;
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
    cancelProjectSaves([...projectSaveTimers.keys()]);
    queuedPersistState = null;
    loadedCanvasSession = null;
    accountCanvasSyncEnabled = false;
    applyingCanvasState = true;
    try { useCanvasStore.setState({ projects: [], hydrated: false }); }
    finally { applyingCanvasState = false; }
}

export const useCanvasStore = create<CanvasStore>()(
    persist(
        (set, get) => ({
            hydrated: false,
            projects: [],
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
                queueProjectSave(project);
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
                queueProjectSave(project);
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
                queueProjectSave(nextProject);
            },
            deleteProjects: (ids) => {
                requireAccountSession();
                cancelProjectSaves(ids);
                void deleteImagePreviews(
                    get().projects
                        .filter((project) => ids.includes(project.id))
                        .flatMap((project) => project.nodes.map((node) => `canvas-node:${project.id}:${node.id}`)),
                );
                set((state) => ({
                    projects: state.projects.filter(
                        (project) => !ids.includes(project.id),
                    ),
                }));
            },
            updateProject: (id, patch, options) => {
                const session = requireAccountSession();
                const project = get().projects.find((item) => item.id === id);
                if (!project) return;
                const nextProject = { ...project, ...patch, updatedAt: new Date().toISOString() };
                set((state) => ({ projects: state.projects.map((item) => item.id === id ? nextProject : item) }));
                if (!options?.immediate) {
                    queueProjectSave(nextProject, false, session);
                    return;
                }
                if (saveTimer) clearTimeout(saveTimer);
                saveTimer = null;
                // 真实 task ID 的确认检查点：本地落盘可等待，远端也不再经过 debounce。
                return Promise.all([persistCanvasSnapshot({ projects: get().projects }, session), queueProjectSave(nextProject, true, session)]).then(() => undefined);
            },
            syncWithRemote: async (token, syncEnabled) => {
                const session = requireAccountSession();
                if (!token || token !== useUserStore.getState().token) return;
                accountCanvasSyncEnabled = syncEnabled;
                if (!syncEnabled) return;
                const remoteProjects = await listCanvasProjects(token).catch(() => null);
                if (!remoteProjects || !useUserStore.getState().isAccountSessionCurrent(session)) return;
                const projects = await reconcileCanvasProjects(token, remoteProjects, get().projects, session);
                assertAccountSession(session);
                if (saveTimer) clearTimeout(saveTimer);
                saveTimer = null;
                queuedPersistState = { projects };
                set({ projects });
                await persistCanvasSnapshot({ projects }, session);
            },
            setSyncEnabled: (enabled) => {
                if (!useUserStore.getState().captureAccountSession()) return;
                accountCanvasSyncEnabled = enabled;
            },
        }),
        {
            name: CANVAS_STORE_KEY,
            storage: canvasStorage,
            skipHydration: true,
            partialize: (state) => ({ projects: state.projects }) as StorageValue<CanvasStore>["state"],
            merge: (persisted, current) => {
                const snapshot = persisted as (PersistedCanvasState & { hydrationSession: AccountSession }) | undefined;
                if (!snapshot || !useUserStore.getState().isAccountSessionCurrent(snapshot.hydrationSession)) return current;
                loadedCanvasSession = snapshot.hydrationSession;
                return { ...current, projects: snapshot.projects, hydrated: true };
            },
        },
    ),
);

useUserStore.subscribe((state, previous) => {
    if (state.identityRevision !== previous.identityRevision) resetCanvasStore();
});

export function mergeCanvasProjects(
    remoteProjects: CanvasProject[],
    localProjects: CanvasProject[],
): CanvasProject[] {
    const projects = new Map<string, CanvasProject>();
    [...localProjects, ...remoteProjects].forEach((project) => {
        const previous = projects.get(project.id);
        if (
            !previous ||
            Date.parse(project.updatedAt || "") >=
            Date.parse(previous.updatedAt || "")
        ) {
            projects.set(project.id, project);
        }
    });
    return Array.from(projects.values()).sort(
        (a, b) =>
            Date.parse(b.updatedAt || "") -
            Date.parse(a.updatedAt || ""),
    );
}
