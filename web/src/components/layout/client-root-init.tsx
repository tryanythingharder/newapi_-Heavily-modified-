"use client";

import type { ReactNode } from "react";
import { Fragment, Suspense, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { App } from "antd";

import { assertAccountSession } from "@/lib/account-scoped-storage";
import { BootstrapShell } from "@/components/layout/bootstrap-shell";
import { fetchUserConfig } from "@/services/api/user-config";
import { replaceWorkflowChannels } from "@/services/workflow-channel-storage";
import { STORAGE_SYNC_FAILED_EVENT, defaultUserStorageProvider, defaultUserWebDAVStorageProvider, saveUserStorageProvider, saveUserWebDAVStorageProvider } from "@/services/image-storage";
import { hydrateAccountConfig, resetAccountConfig, useConfigStore, type AiConfig } from "@/stores/use-config-store";
import { useUserStore, type AccountSession } from "@/stores/use-user-store";
import { useChannelTranslationStore } from "@/stores/use-channel-translation-store";
import { useThemeStore } from "@/stores/use-theme-store";

/** 消息只用于通知与导航，绝不作为账号鉴权来源。 */
export function isCanvasHostMessage(event: Pick<MessageEvent, "origin" | "source">) {
    return window.parent !== window && event.origin === window.location.origin && event.source === window.parent;
}

export function requestCanvasHostNavigation(target: "keys" | "wallet" | "login" | "return" | "usage" | "tasks" | "canvas", projectId?: string) {
    if (window.parent === window) return;
    window.parent.postMessage({ type: "canvas:host-navigate", target, ...(target === "canvas" && projectId ? { projectId } : {}) }, window.location.origin);
}

/** Follow the host's single theme preference instead of persisting a second copy. */
export function requestCanvasHostTheme(theme: "light" | "dark") {
    if (window.parent === window) return;
    window.parent.postMessage({ type: "canvas:theme-request", theme }, window.location.origin);
}

/** 只有同源主站控制台才省略外层重复顶栏；跨源访问父 window.location 时按独立页面处理。 */
export function isCanvasConsoleEmbed() {
    if (typeof window === "undefined" || window.parent === window) return false;
    try {
        return window.parent.location.origin === window.location.origin && window.parent.location.pathname.replace(/\/+$/, "") === "/playground-canvas";
    } catch {
        return false;
    }
}

let lastCanvasRoute = "";
export function notifyCanvasRoute() {
    if (window.parent === window) return;
    const { pathname, search, hash } = window.location;
    if (pathname !== "/canvas" && !pathname.startsWith("/canvas/")) return;
    const path = `${pathname}${search}${hash}`;
    if (path === lastCanvasRoute) return;
    lastCanvasRoute = path;
    window.parent.postMessage({ type: "canvas:navigate", path }, window.location.origin);
}

let bootstrapPromise: Promise<void> | null = null;

/** 服务端明确 standalone 才放行直连；同账号续期不重置 epoch、作品或配置。 */
export function bootstrapCanvasIdentity(): Promise<void> {
    if (bootstrapPromise) return bootstrapPromise;
    const identityRevision = useUserStore.getState().identityRevision;
    const promise = (async () => {
        try {
            await useConfigStore.getState().refreshGateway();
            if (useUserStore.getState().identityRevision !== identityRevision) return;
            const gateway = useConfigStore.getState().gateway;
            if (!gateway) return;
            if (gateway.embedded) {
                if (!gateway.authenticated || !gateway.userId) {
                    useUserStore.getState().clearGatewaySession();
                    requestCanvasHostNavigation("login");
                    return;
                }
                useUserStore.getState().setGatewaySession(gateway.userId);
            } else {
                if (window.parent !== window || useUserStore.getState().runtimeMode === "embedded") return;
                useUserStore.getState().setRuntimeMode("standalone");
            }
            await useUserStore.getState().hydrateUser();
        } finally {
            bootstrapPromise = null;
        }
    })();
    bootstrapPromise = promise;
    return promise;
}

// 仅路由通知需要读取查询串，静态预渲染时不要阻塞启动外壳与账户初始化。
function CanvasRouteSync() {
    const pathname = usePathname();
    const query = useSearchParams();
    useEffect(() => {
        if (window.parent !== window) window.parent.postMessage({ type: "canvas:ready" }, window.location.origin);
        window.addEventListener("hashchange", notifyCanvasRoute);
        window.addEventListener("popstate", notifyCanvasRoute);
        return () => {
            window.removeEventListener("hashchange", notifyCanvasRoute);
            window.removeEventListener("popstate", notifyCanvasRoute);
            lastCanvasRoute = "";
        };
    }, []);
    useEffect(() => {
        notifyCanvasRoute();
    }, [pathname, query]);
    return null;
}

export function ClientRootInit({ children }: { children: ReactNode }) {
    const { message } = App.useApp();
    const queryClient = useQueryClient();
    const handledConfigParams = useRef(false);
    const pathname = usePathname();
    const runtimeMode = useUserStore((state) => state.runtimeMode);
    const identityRevision = useUserStore((state) => state.identityRevision);
    const accountKey = useUserStore((state) => state.accountSessionKey());
    const isReady = useUserStore((state) => state.isReady);
    const token = useUserStore((state) => state.token);
    const user = useUserStore((state) => state.user);
    const [preparedSession, setPreparedSession] = useState<AccountSession | null>(null);
    const publicSettings = useConfigStore((state) => state.publicSettings);
    const loadPublicSettings = useConfigStore((state) => state.loadPublicSettings);
    const updateConfig = useConfigStore((state) => state.updateConfig);
    const openConfigDialog = useConfigStore((state) => state.openConfigDialog);
    const isLoginPage = pathname === "/login" || pathname === "/admin/login";

    useEffect(() => {
        const onSyncFailed = (event: Event) => {
            const detail = (event as CustomEvent<string>).detail;
            message.warning({ key: STORAGE_SYNC_FAILED_EVENT, content: `云端同步失败，已保留原始素材${detail ? `：${detail}` : ""}` });
        };
        window.addEventListener(STORAGE_SYNC_FAILED_EVENT, onSyncFailed);
        return () => window.removeEventListener(STORAGE_SYNC_FAILED_EVENT, onSyncFailed);
    }, [message]);

    useEffect(() => {
        void loadPublicSettings().catch(() => undefined);
    }, [loadPublicSettings]);

    useEffect(() => {
        const refresh = () => { void bootstrapCanvasIdentity().catch(() => undefined); };
        const onHostMessage = (event: MessageEvent) => {
            if (!isCanvasHostMessage(event) || !event.data || typeof event.data !== "object") return;
            if (event.data.type === "new-api:canvas-session") refresh();
            if (event.data.type === "new-api:canvas-theme" && (event.data.theme === "dark" || event.data.theme === "light")) useThemeStore.getState().setHostTheme(event.data.theme);
        };
        window.addEventListener("message", onHostMessage);
        window.addEventListener("online", refresh);
        refresh();
        return () => {
            window.removeEventListener("message", onHostMessage);
            window.removeEventListener("online", refresh);
        };
    }, []);

    useEffect(() => useUserStore.subscribe((state, previous) => {
        if (state.identityRevision === previous.identityRevision) return;
        resetAccountConfig();
        // QueryClient 生命周期长于账户子树，不能让新账户命中旧账户的设置/列表缓存。
        void queryClient.cancelQueries();
        queryClient.clear();
    }), [queryClient]);

    useEffect(() => {
        const session = useUserStore.getState().captureAccountSession();
        if (!session) return;
        let cancelled = false;
        void (async () => {
            await hydrateAccountConfig();
            assertAccountSession(session);
            // 本地账号配置就绪即可放行渲染；模型目录要走网络（每枚令牌一次 /models），
            // 不阻塞首屏，改为后台拉取，拉回后由 store 更新触发重渲染。
            if (!cancelled) setPreparedSession(session);
            if (useUserStore.getState().runtimeMode === "embedded") {
                void useConfigStore.getState().loadGatewayModels().catch(() => undefined);
            }
        })().catch(() => undefined);
        return () => { cancelled = true; };
    }, [accountKey, identityRevision, isReady]);

    useEffect(() => {
        if (runtimeMode !== "standalone" || !token || user?.role !== "admin") return;
        updateConfig("channelMode", "remote");
    }, [runtimeMode, token, updateConfig, user?.role]);

    useEffect(() => {
        const session = useUserStore.getState().captureAccountSession();
        if (!session || !token || !user?.id || !preparedSession || !useUserStore.getState().isAccountSessionCurrent(preparedSession)) return;
        const accountId = user.id;
        const translationRevision = useChannelTranslationStore.getState().revisions[accountId] || 0;
        let cancelled = false;
        void fetchUserConfig(token).then(async (payload) => {
            if (cancelled) return;
            assertAccountSession(session);
            // 内置偏好由账户 scoped config 恢复，不允许旧服务器配置覆盖网关渠道与密钥。
            if (runtimeMode === "standalone" && payload.modelConfig) {
                const { workflowChannels, channelTranslations, ...modelConfig } = payload.modelConfig;
                await useChannelTranslationStore.getState().replace(accountId, channelTranslations || [], translationRevision);
                assertAccountSession(session);
                if (cancelled) return;
                if (workflowChannels !== undefined) await replaceWorkflowChannels(accountId, workflowChannels);
                assertAccountSession(session);
                if (cancelled) return;
                Object.entries(modelConfig).forEach(([key, value]) => updateConfig(key as keyof AiConfig, value as never));
                updateConfig("workflowSyncTouched", true);
            }
            assertAccountSession(session);
            const config = useConfigStore.getState().config;
            if (config.syncStorageConfig && payload.storageProvider?.s3) saveUserStorageProvider({ ...defaultUserStorageProvider(), ...payload.storageProvider.s3, type: "s3" });
            if (config.syncWebDAVStorageConfig && payload.storageProvider?.webdav) saveUserWebDAVStorageProvider({ ...defaultUserWebDAVStorageProvider(), ...payload.storageProvider.webdav, type: "webdav" });
        }).catch(() => undefined);
        return () => { cancelled = true; };
    }, [accountKey, identityRevision, preparedSession, runtimeMode, token, updateConfig, user?.id]);

    useEffect(() => {
        if (runtimeMode !== "standalone" || !isReady || !preparedSession || !useUserStore.getState().isAccountSessionCurrent(preparedSession)) return;
        if (handledConfigParams.current) return;
        const params = new URLSearchParams(window.location.search);
        const baseUrl = params.get("baseUrl") || params.get("baseurl");
        const apiKey = params.get("apiKey") || params.get("apikey");
        if ((!baseUrl && !apiKey) || !publicSettings) return;
        handledConfigParams.current = true;
        for (const key of ["baseUrl", "baseurl", "apiKey", "apikey"]) params.delete(key);
        window.history.replaceState(null, "", `${window.location.pathname}${params.size ? `?${params}` : ""}${window.location.hash}`);
        if (!publicSettings.modelChannel.allowCustomChannel) {
            openConfigDialog(false);
            message.error("后台未允许用户自定义渠道，请联系管理员进行配置");
            return;
        }
        updateConfig("channelMode", "local");
        if (baseUrl) updateConfig("baseUrl", baseUrl);
        if (apiKey) updateConfig("apiKey", apiKey);
        openConfigDialog(false);
    }, [isReady, message, openConfigDialog, preparedSession, publicSettings, runtimeMode, updateConfig]);

    // 模式待定、内置身份撤销与账号配置未就绪时，不挂载任何业务子树或登录表单，
    // 改为渲染不读取账号数据的加载外壳（此前直接 return null，慢网络下是纯白屏）。
    const preparing = runtimeMode === "pending" || (runtimeMode === "embedded" && !isReady) ||
        (!isLoginPage && (!isReady || !preparedSession || preparedSession.identityRevision !== identityRevision || preparedSession.accountKey !== accountKey));
    return (
        <>
            <Suspense fallback={null}><CanvasRouteSync /></Suspense>
            {preparing ? <BootstrapShell /> : <Fragment key={`${runtimeMode}:${accountKey}:${identityRevision}`}>{children}</Fragment>}
        </>
    );
}
