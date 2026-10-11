"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

import { AUTH_TOKEN_KEY, fetchCurrentUser, login, register, type AuthPayload, type AuthUser } from "@/services/api/auth";

/**
 * 内置模式下的会话标记。它不是凭据：画布服务端只认网关（new-api）注入的签名身份，
 * 这个值仅用于让前端各处“是否已登录”的判断成立，因此不写入持久化存储。
 */
export const GATEWAY_SESSION_MARKER = "gateway-session";

export type RuntimeMode = "pending" | "standalone" | "embedded";
export type AccountSession = Readonly<{ accountKey: string; identityRevision: number }>;

type UserStore = {
    token: string;
    user: AuthUser | null;
    gatewayUserId: string;
    runtimeMode: RuntimeMode;
    /** 只在身份改变或撤销时递增；同账号续期不打断在途任务。 */
    identityRevision: number;
    isReady: boolean;
    isLoading: boolean;
    setRuntimeMode: (mode: Exclude<RuntimeMode, "pending">) => void;
    setSession: (token: string, user: AuthUser) => void;
    clearSession: () => void;
    /** 只能使用服务端 gateway/config 确认的 ID，不能使用 postMessage 中的身份。 */
    setGatewaySession: (gatewayUserId: string) => void;
    clearGatewaySession: () => void;
    accountSessionKey: () => string;
    captureAccountSession: () => AccountSession | null;
    isAccountSessionCurrent: (session: AccountSession | null) => boolean;
    hasAccountSession: () => boolean;
    hydrateUser: () => Promise<void>;
    login: (payload: AuthPayload) => Promise<AuthUser>;
    register: (payload: AuthPayload) => Promise<AuthUser>;
};

let userHydration: { accountKey: string; identityRevision: number; promise: Promise<void> } | null = null;

/**
 * 捕获当前账号身份快照，供异步流程在返回时校验。身份未确认（pending）时返回 null，
 * 调用方应放弃写入而不是落到某个默认命名空间。
 */
export function captureAccountSession(): AccountSession | null {
    return useUserStore.getState().captureAccountSession();
}

/** 校验快照是否仍属于当前账号且未被换号/退出作废。 */
export function isAccountSessionCurrent(session: AccountSession | null): boolean {
    return useUserStore.getState().isAccountSessionCurrent(session);
}

export const useUserStore = create<UserStore>()(
    persist(
        (set, get) => ({
            token: "",
            user: null,
            gatewayUserId: "",
            runtimeMode: "pending",
            identityRevision: 0,
            isReady: false,
            isLoading: false,
            setRuntimeMode: (runtimeMode) => {
                const current = get();
                if (current.runtimeMode === runtimeMode) return;
                // 已确认内置模式后不能因为引导失败降级为独立直连。
                if (current.runtimeMode === "embedded" && runtimeMode === "standalone") return;
                set({ runtimeMode, gatewayUserId: "", user: null, token: runtimeMode === "embedded" ? "" : current.token, isReady: false, isLoading: false, identityRevision: current.identityRevision + 1 });
            },
            setSession: (token, user) => {
                if (get().runtimeMode !== "standalone" || !token || token === GATEWAY_SESSION_MARKER) throw new Error("请从站点登录");
                const changed = get().token !== token || get().user?.id !== user.id;
                set({ token, user, gatewayUserId: "", isReady: true, isLoading: false, identityRevision: get().identityRevision + Number(changed) });
            },
            clearSession: () => {
                if (get().runtimeMode !== "standalone") {
                    get().clearGatewaySession();
                    return;
                }
                set({ token: "", user: null, gatewayUserId: "", isReady: true, isLoading: false, identityRevision: get().identityRevision + Number(Boolean(get().token || get().user)) });
            },
            setGatewaySession: (gatewayUserId) => {
                if (!gatewayUserId) return;
                const changed = get().runtimeMode !== "embedded" || get().gatewayUserId !== gatewayUserId;
                set({ runtimeMode: "embedded", gatewayUserId, token: GATEWAY_SESSION_MARKER, user: changed ? null : get().user, isReady: true, isLoading: false, identityRevision: get().identityRevision + Number(changed) });
            },
            clearGatewaySession: () => {
                const changed = get().runtimeMode !== "embedded" || Boolean(get().gatewayUserId || get().token || get().user);
                set({ runtimeMode: "embedded", gatewayUserId: "", token: "", user: null, isReady: false, isLoading: false, identityRevision: get().identityRevision + Number(changed) });
            },
            accountSessionKey: () => {
                const { runtimeMode, gatewayUserId, token } = get();
                if (runtimeMode === "embedded") return gatewayUserId ? `gateway:${gatewayUserId}` : "";
                return runtimeMode === "standalone" && token !== GATEWAY_SESSION_MARKER ? token : "";
            },
            captureAccountSession: () => {
                const state = get();
                if (!state.isReady || state.runtimeMode === "pending" || (state.runtimeMode === "embedded" && !state.gatewayUserId)) return null;
                return { accountKey: state.accountSessionKey(), identityRevision: state.identityRevision };
            },
            isAccountSessionCurrent: (session) => Boolean(session && get().isReady && get().runtimeMode !== "pending" && session.accountKey === get().accountSessionKey() && session.identityRevision === get().identityRevision),
            hasAccountSession: () => get().isReady && Boolean(get().accountSessionKey()),
            hydrateUser: () => {
                const { runtimeMode, token, identityRevision } = get();
                if (runtimeMode === "pending" || (runtimeMode === "embedded" && !get().gatewayUserId)) return Promise.resolve();
                const accountKey = get().accountSessionKey();
                if (userHydration?.accountKey === accountKey && userHydration.identityRevision === identityRevision) return userHydration.promise;
                set({ isLoading: true });
                const promise = (async () => {
                    try {
                        const user = await fetchCurrentUser(token);
                        if (get().accountSessionKey() !== accountKey || get().identityRevision !== identityRevision) return;
                        if (user.role === "guest") {
                            get().clearSession();
                            return;
                        }
                        set({ user, isReady: true });
                    } catch {
                        // 网络失败不能清掉已确认身份或用户数据；初次验证失败保持 gate 关闭。
                    } finally {
                        if (get().accountSessionKey() === accountKey && get().identityRevision === identityRevision) set({ isLoading: false });
                        if (userHydration?.accountKey === accountKey && userHydration.identityRevision === identityRevision) userHydration = null;
                    }
                })();
                userHydration = { accountKey, identityRevision, promise };
                return promise;
            },
            login: async (payload) => {
                if (get().runtimeMode !== "standalone") throw new Error("请从站点登录");
                const revision = get().identityRevision;
                set({ isLoading: true });
                try {
                    const session = await login(payload);
                    if (get().identityRevision !== revision || get().runtimeMode !== "standalone") throw new Error("登录状态已变化，请重试");
                    get().setSession(session.token, session.user);
                    return session.user;
                } finally {
                    if (get().identityRevision === revision) set({ isLoading: false });
                }
            },
            register: async (payload) => {
                if (get().runtimeMode !== "standalone") throw new Error("请从站点登录");
                const revision = get().identityRevision;
                set({ isLoading: true });
                try {
                    const session = await register(payload);
                    if (get().identityRevision !== revision || get().runtimeMode !== "standalone") throw new Error("登录状态已变化，请重试");
                    get().setSession(session.token, session.user);
                    return session.user;
                } finally {
                    if (get().identityRevision === revision) set({ isLoading: false });
                }
            },
        }),
        {
            name: AUTH_TOKEN_KEY,
            // 内置模式的会话标记不是凭据，不落盘：每次加载都重新向网关确认身份。
            partialize: (state) => ({ token: state.gatewayUserId ? "" : state.token }),
            onRehydrateStorage: () => (state) => {
                if (state) state.isReady = false;
            },
        },
    ),
);
