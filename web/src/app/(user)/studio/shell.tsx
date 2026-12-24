"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Camera, Check, ChevronDown, FolderOpen, Images, LogOut, Moon, PanelsTopLeft, Sparkles, Sun, UserRound } from "lucide-react";
import { Popover } from "radix-ui";
import { requestCanvasHostNavigation, requestCanvasHostTheme } from "@/components/layout/client-root-init";
import { StudioTaskButton } from "@/components/studio-tasks-tray";
import { useConfigStore } from "@/stores/use-config-store";
import { studioTheme, useThemeStore } from "@/stores/use-theme-store";
import { useUserStore } from "@/stores/use-user-store";
import { useStudioScope } from "./use-studio-scope";
import { lastMode, rememberMode } from "./studio-session";
import { ToastProvider } from "./ui";
import styles from "./workspace.module.css";

const NAV = [
    { href: "/studio", label: "创作", Icon: Sparkles },
    { href: "/studio/ecommerce", label: "电商摄影", Icon: Camera },
    { href: "/canvas", label: "画布", Icon: PanelsTopLeft },
    { href: "/studio/works", label: "作品库", Icon: Images },
    { href: "/assets", label: "我的素材", Icon: FolderOpen },
];

function StudioNavigation() {
    const path = usePathname();
    const mode = useSearchParams().get("mode");
    const scope = useStudioScope();
    const [open, setOpen] = useState(false);
    const current = NAV.find(item => item.href === path) ?? NAV[0];
    useEffect(() => {
        setOpen(false);
        if (scope && path === "/studio" && (mode === "image" || mode === "video")) rememberMode(scope, mode);
    }, [path, mode, scope]);
    const links = NAV.map(({ href, label, Icon }) => <Link key={href}
        href={href === "/studio" && scope ? href + "?mode=" + (path === href && mode === "video" ? mode : lastMode(scope)) : href}
        onClick={(event) => {
            setOpen(false);
            if (href !== "/canvas" || window.parent === window) return;
            event.preventDefault();
            requestCanvasHostNavigation("canvas");
        }} aria-current={current.href === href ? "page" : undefined}>
        <Icon size={16} aria-hidden />{label}{current.href === href && <Check className={styles.check} size={16} aria-hidden />}
    </Link>);
    return <>
        <nav className={styles.nav} aria-label="工作区">{links}</nav>
        <Popover.Root open={open} onOpenChange={setOpen}>
            <Popover.Trigger className={styles.mobile} aria-label={"切换工作区，当前" + current.label}><current.Icon size={17} />{current.label}<ChevronDown size={16} /></Popover.Trigger>
            <Popover.Content align="start" sideOffset={4} collisionPadding={8} className={styles.menu} aria-label="切换工作区"><nav>{links}</nav></Popover.Content>
        </Popover.Root>
    </>;
}

export function StudioShell({ children }: { children: React.ReactNode }) {
    const path = usePathname();
    const user = useUserStore((s) => s.user);
    const gateway = useConfigStore((s) => s.gateway);
    const theme = useThemeStore(studioTheme);
    const setTheme = useThemeStore((s) => s.setTheme);
    const account = user?.displayName || user?.username || (gateway?.authenticated ? "主站用户 " + (gateway.userId || "") : "访客预览");
    const embedded = Boolean(gateway?.embedded);
    const host = process.env.NEXT_PUBLIC_BASE_PATH ? "/" : process.env.NEXT_PUBLIC_STUDIO_HOME;
    const home = () => {
        if (embedded && window.parent !== window) requestCanvasHostNavigation("return");
        else if (host) window.location.assign(host);
    };
    return <ToastProvider>
        <div className={styles.shell} data-shop={path === "/studio/ecommerce"} data-workbench={path === "/studio"} data-theme={theme}>
            <header className={styles.header}>
                {!embedded && <Link href="/studio" className={styles.brand} aria-label="New API 创作台"><Sparkles size={19} />创作台</Link>}
                <Suspense><StudioNavigation /></Suspense>
                <div className={styles.tools}>
                    <StudioTaskButton />
                    <Popover.Root key={path}>
                        <Popover.Trigger className={styles.account} aria-label={"账号菜单，" + account}>
                            <UserRound size={16} /><span>{account}</span><ChevronDown size={14} />
                        </Popover.Trigger>
                        <Popover.Content align="end" sideOffset={4} collisionPadding={8} className={styles.menu} aria-label="账号和外观">
                            <strong>{account}</strong>
                            <button onClick={() => {
                                const next = theme === "dark" ? "light" : "dark";
                                if (window.parent !== window) requestCanvasHostTheme(next); else setTheme(next);
                            }}>{theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}切换{theme === "dark" ? "浅色" : "深色"}模式</button>
                            {(embedded || host) && <button onClick={home}><LogOut size={17} />返回主站</button>}
                        </Popover.Content>
                    </Popover.Root>
                </div>
            </header>
            <div className={styles.stage}>{children}</div>
        </div>
    </ToastProvider>;
}
