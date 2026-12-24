"use client";

import { withBasePath } from "@/lib/base-path";
import { ArrowLeft, Menu } from "lucide-react";
import { StudioTaskButton } from "@/components/studio-tasks-tray";
import { requestCanvasHostNavigation } from "@/components/layout/client-root-init";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { navigationToolHref, navigationTools, type NavigationToolSlug } from "@/constant/navigation-tools";
import { openCanvasOnboarding } from "@/components/canvas-onboarding";
import { MobileNavDrawer } from "@/components/layout/mobile-nav-drawer";
import { UserStatusActions } from "@/components/layout/user-status-actions";
import { cn } from "@/lib/utils";
import { useConfigStore } from "@/stores/use-config-store";
import { useEffect, useState } from "react";

// 配置弹窗有 800+ 行且引入大量 service。它是顶栏的常驻子节点，若静态引入会进入每个页面的
// 初始 chunk；改为首次打开时再加载，加载后保持挂载以保留关闭动画。
const AppConfigModal = dynamic(() => import("@/components/layout/app-config-modal").then((module) => module.AppConfigModal), { ssr: false });

export function AppTopNav() {
    const pathname = usePathname();
    const [mobileNavOpen, setMobileNavOpen] = useState(false);
    const gatewayEmbedded = useConfigStore((state) => state.gateway?.embedded === true);
    const isConfigOpen = useConfigStore((state) => state.isConfigOpen);
    const [configModalMounted, setConfigModalMounted] = useState(false);
    const hideHeader = /^\/canvas\/[^/]+/.test(pathname);
    // 作品库与创作台都在 /studio 下，按完整入口前缀匹配，避免互相抢高亮。
    const activeToolSlug = [...navigationTools]
        .filter((tool) => pathname === navigationToolHref(tool) || pathname.startsWith(navigationToolHref(tool) + "/"))
        .sort((a, b) => navigationToolHref(b).length - navigationToolHref(a).length)[0]?.slug as NavigationToolSlug | undefined;

    // 首次打开配置弹窗时挂载，之后保持挂载（关闭动画依赖它仍在树上）。
    useEffect(() => {
        if (isConfigOpen) setConfigModalMounted(true);
    }, [isConfigOpen]);

    return (
        <>
            {!hideHeader ? (
                <header className={cn("sticky top-0 z-20 shrink-0 border-b border-stone-200 bg-background/90 backdrop-blur-xl dark:border-stone-800", gatewayEmbedded ? "h-12" : "h-16")}>
                    <div className={cn("mx-auto flex h-full max-w-7xl items-stretch justify-between", gatewayEmbedded ? "gap-3 px-4" : "gap-5 px-6")}>
                        <div className="flex min-w-0 items-center">
                            {!gatewayEmbedded ? <Link href="/" className="flex h-full shrink-0 items-center gap-2 text-sm font-semibold leading-none tracking-tight text-stone-950 transition hover:text-stone-600 dark:text-stone-100 dark:hover:text-stone-300">
                                <span
                                    className="size-5 shrink-0 bg-current"
                                    style={{
                                        mask: `url(${withBasePath("/logo.svg")}) center / contain no-repeat`,
                                        WebkitMask: `url(${withBasePath("/logo.svg")}) center / contain no-repeat`,
                                    }}
                                />
                                <span className="text-base font-medium">AI Studio</span>
                            </Link> : null}

                            <button
                                type="button"
                                className="ml-3 inline-flex size-8 shrink-0 items-center justify-center text-stone-600 transition hover:text-stone-950 md:hidden dark:text-stone-300 dark:hover:text-white"
                                onClick={() => setMobileNavOpen(true)}
                                aria-label="打开导航菜单"
                                title="导航菜单"
                            >
                                <Menu className="size-5" />
                            </button>

                            <nav className={cn("hide-scrollbar hidden min-w-0 items-center overflow-x-auto md:flex", gatewayEmbedded ? "ml-0 h-12 gap-5" : "ml-8 h-16 gap-7")}>
                                {navigationTools.map((tool) => {
                                    const Icon = tool.icon;
                                    const active = tool.slug === activeToolSlug;
                                    return (
                                        <Link
                                            key={tool.slug}
                                            href={navigationToolHref(tool)}
                                            className={cn(
                                                "relative flex shrink-0 items-center gap-2 text-sm leading-6 transition after:absolute after:inset-x-0 after:bottom-0 after:h-px",
                                                gatewayEmbedded ? "h-12" : "h-16",
                                                active
                                                    ? "font-medium text-stone-950 after:bg-stone-950 dark:text-stone-100 dark:after:bg-stone-100"
                                                    : "text-stone-500 after:bg-transparent hover:text-stone-950 dark:text-stone-400 dark:hover:text-stone-100",
                                            )}
                                        >
                                            <Icon className="size-4" />
                                            <span className="truncate">{tool.label}</span>
                                        </Link>
                                    );
                                })}
                            </nav>
                        </div>

                        <div className="my-auto flex h-9 min-w-0 items-center justify-end gap-2 justify-self-end whitespace-nowrap">
                            {gatewayEmbedded ? (
                                <>
                                    <button
                                        type="button"
                                        className="shrink-0 text-xs text-stone-500 transition hover:text-stone-950 dark:text-stone-400 dark:hover:text-stone-100"
                                        onClick={openCanvasOnboarding}
                                    >
                                        新手引导
                                    </button>
                                    <StudioTaskButton />
                                    <button type="button" className="inline-flex shrink-0 items-center gap-1 text-xs text-stone-500 transition hover:text-stone-950 dark:text-stone-400 dark:hover:text-stone-100" onClick={() => { if (window.parent === window) window.location.assign("/"); else requestCanvasHostNavigation("return"); }}>
                                        <ArrowLeft className="size-3.5" />返回主站
                                    </button>
                                </>
                            ) : <UserStatusActions />}
                        </div>
                    </div>
                </header>
            ) : null}

            <MobileNavDrawer open={mobileNavOpen} activeToolSlug={activeToolSlug} onClose={() => setMobileNavOpen(false)} />
            {configModalMounted ? <AppConfigModal /> : null}
        </>
    );
}
