"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";

import { AppTopNav } from "@/components/layout/app-top-nav";
import { BootstrapShell } from "@/components/layout/bootstrap-shell";
import { CanvasOnboarding } from "@/components/canvas-onboarding";
import { assertAccountSession } from "@/lib/account-scoped-storage";
import { fetchUserConfig } from "@/services/api/user-config";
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
    const usesStudioShell = pathname === "/studio" || pathname.startsWith("/studio/");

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
            await Promise.all([canvas.rehydrateCanvasStore(), assets.rehydrateAssetStore()]);
            assertAccountSession(session);
            // 本地缓存（IndexedDB）就绪即可渲染画布；云端配置与素材同步要走网络，
            // 挪到后台执行，首屏不再等它们。
            if (!cancelled) setHydratedSession(session);
            if (token) {
                try {
                    const config = await fetchUserConfig(token);
                    assertAccountSession(session);
                    const syncEnabled = config.syncCapabilities?.userData === true;
                    canvas.useCanvasStore.getState().setSyncEnabled(syncEnabled);
                    await assets.useAssetStore.getState().hydrateAccountAssets(token, syncEnabled);
                } catch {
                    // 同账户服务暂不可达时仍使用自己的本地缓存，不能清空已有作品。
                }
            }
        })().catch(() => undefined);
        return () => { cancelled = true; };
    }, [accountKey, identityRevision, isLoginPage, isReady]);

    // 身份模式未定时仍是纯加载态；账号缓存就绪前先渲染顶栏外壳，内容区显示骨架，
    // 而不是整页 return null（此前慢网络下看不到任何东西）。
    if (runtimeMode === "pending") return <BootstrapShell />;
    const contentReady = isLoginPage || (isReady && hydratedSession?.accountKey === accountKey && hydratedSession?.identityRevision === identityRevision);
    return (
        <div key={`${runtimeMode}:${accountKey}:${identityRevision}`} className="flex h-dvh flex-col overflow-hidden bg-background text-foreground">
            {!usesStudioShell && <AppTopNav />}
            {!usesStudioShell && <CanvasOnboarding />}
            <div className="min-h-0 flex-1 overflow-hidden">
                {!contentReady ? <BootstrapShell fullscreen={false} /> : isProtectedPage && (!isReady || !user) ? null : children}
            </div>
        </div>
    );
}
