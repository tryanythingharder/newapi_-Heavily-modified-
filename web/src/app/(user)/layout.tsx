"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";

import { AppTopNav } from "@/components/layout/app-top-nav";
import { BootstrapShell } from "@/components/layout/bootstrap-shell";
import { CanvasOnboarding } from "@/components/canvas-onboarding";
import { assertAccountSession } from "@/lib/account-scoped-storage";
import { StudioTasksTray } from "@/components/studio-tasks-tray";
import { StudioShell } from "./studio/shell";
import { fetchUserConfig } from "@/services/api/user-config";
import { bindStudioTasks } from "@/stores/studio-tasks";
import { useUserStore, type AccountSession } from "@/stores/use-user-store";

const protectedPrefixes = ["/asset-library"];

export default function UserLayout({ children }: { children: ReactNode }) {
    const pathname = usePathname();
    const router = useRouter();
    const user = useUserStore((state) => state.user);
    const isReady = useUserStore((state) => state.isReady);
    const runtimeMode = useUserStore((state) => state.runtimeMode);
    const identityRevision = useUserStore((state) => state.identityRevision);
    const accountKey = useUserStore((state) => state.accountSessionKey());
    const [hydratedSession, setHydratedSession] = useState<AccountSession | null>(null);
    const isLoginPage = pathname === "/login";
    const isProtectedPage = protectedPrefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
    // 创作台自带侧栏外壳，不再叠一层应用顶栏。
    const isAssetsPage = pathname === "/assets" || pathname.startsWith("/assets/");
    // /studio/* is wrapped by studio/layout.tsx; /assets is a sibling and must be wrapped here.
    const usesStudioShell = pathname === "/studio" || pathname.startsWith("/studio/") || isAssetsPage;
    const usesCanvasStage = pathname === "/canvas" || pathname.startsWith("/canvas/");

    useEffect(() => {
        if (!isReady || !isProtectedPage || user) return;
        if (runtimeMode === "embedded") return; // 内置登录由根初始化与宿主处理，不跳独立登录。
        router.replace(`/login?redirect=${encodeURIComponent(pathname)}`);
    }, [isProtectedPage, isReady, pathname, router, runtimeMode, user]);

    useEffect(() => {
        const session = useUserStore.getState().captureAccountSession();
        if (!session || isLoginPage) return;
        const token = useUserStore.getState().token;
        let cancelled = false;
        void (async () => {
            const [canvas, assets] = await Promise.all([import("@/app/(user)/canvas/stores/use-canvas-store"), import("@/stores/use-asset-store")]);
            assertAccountSession(session);
            // 素材清理依赖旧画布的引用列表。这里只读取本机记录，不向账号同步画布。
            await Promise.all([canvas.rehydrateCanvasStore(), assets.rehydrateAssetStore()]);
            assertAccountSession(session);
            if (cancelled) return;
            setHydratedSession(session);
            if (token) {
                try {
                    const config = await fetchUserConfig(token);
                    assertAccountSession(session);
                    const syncEnabled = config.syncCapabilities?.userData === true;
                    await assets.useAssetStore.getState().hydrateAccountAssets(token, syncEnabled);
                } catch {
                    // 同账户服务暂不可达时仍使用自己的本地缓存，不能清空已有作品。
                }
            }
        })().catch(() => undefined);
        return () => { cancelled = true; };
    }, [accountKey, identityRevision, isLoginPage, isReady]);

    const contentReady = isLoginPage || (isReady && hydratedSession?.accountKey === accountKey && hydratedSession?.identityRevision === identityRevision);
    useEffect(() => {
        if (!contentReady || isLoginPage) return;
        return bindStudioTasks();
    }, [accountKey, contentReady, identityRevision, isLoginPage]);

    if (runtimeMode === "pending") return <BootstrapShell />;
    return (
        <div key={`${runtimeMode}:${accountKey}:${identityRevision}`} className="flex h-dvh flex-col overflow-hidden bg-background text-foreground">
            {!usesStudioShell && !usesCanvasStage && <AppTopNav />}
            {!usesStudioShell && !usesCanvasStage && <CanvasOnboarding />}
            <div className="min-h-0 flex-1 overflow-hidden">
                {!contentReady ? <BootstrapShell fullscreen={false} /> : isProtectedPage && (!isReady || !user) ? null : isAssetsPage ? <StudioShell>{children}</StudioShell> : children}
            </div>
            <StudioTasksTray />
        </div>
    );
}
