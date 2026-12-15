"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Frame, Images, LayoutTemplate, Shirt, Sparkles } from "lucide-react";

import { useConfigStore } from "@/stores/use-config-store";
import { useUserStore } from "@/stores/use-user-store";
import { ToastProvider, cn } from "./ui";

const NAV = [
    { href: "/studio", label: "创作", icon: Sparkles },
    { href: "/studio/ecommerce", label: "电商生图", icon: Shirt },
    { href: "/studio/workbench", label: "创作台", icon: LayoutTemplate },
    { href: "/canvas", label: "画布", icon: Frame },
    { href: "/studio/works", label: "作品库", icon: Images },
];

export function StudioShell({ children }: { children: React.ReactNode }) {
    const pathname = usePathname();
    const user = useUserStore((s) => s.user);
    const gateway = useConfigStore((s) => s.gateway);
    // 内嵌模式由主站网关下发身份，没有独立登录态时用网关账号兜底。
    const account = user?.displayName || user?.username || (gateway?.authenticated ? "主站用户 " + (gateway.userId || "") : "");
    const active = [...NAV].filter((n) => pathname === n.href || pathname.startsWith(n.href + "/")).sort((a, b) => b.href.length - a.href.length)[0]?.href;

    return (
        <ToastProvider>
            <div className="flex h-full min-h-0 w-full bg-background text-foreground">
                <aside className="hidden w-[220px] shrink-0 flex-col border-r border-foreground/10 bg-background md:flex">
                    <div className="flex h-14 items-center gap-2 px-5 text-[15px] font-semibold tracking-tight">
                        <span className="grid size-6 place-items-center rounded-lg bg-foreground text-background"><Sparkles className="size-3.5" /></span>
                        AI 创作台
                    </div>
                    <nav className="flex flex-1 flex-col gap-1 px-3 py-2">
                        {NAV.map((item) => {
                            const on = active === item.href;
                            return (
                                <Link key={item.href} href={item.href}
                                    className={cn("flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition",
                                        on ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground")}>
                                    <item.icon className="size-4" />{item.label}
                                </Link>
                            );
                        })}
                    </nav>
                    <div className="border-t border-foreground/10 px-5 py-3 text-xs text-muted-foreground">
                        {account ? <span className="truncate">当前账号 · {account}</span> : <span>未登录主站</span>}
                    </div>
                </aside>
                <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex h-11 shrink-0 items-center gap-1 overflow-x-auto border-b border-foreground/10 px-3 md:hidden">
                        {NAV.map((item) => (
                            <Link key={item.href} href={item.href} className={cn("shrink-0 rounded-lg px-2.5 py-1.5 text-xs", active === item.href ? "bg-muted font-medium text-foreground" : "text-muted-foreground")}>{item.label}</Link>
                        ))}
                    </div>
                    <div className="min-h-0 flex-1 overflow-hidden">{children}</div>
                </div>
            </div>
        </ToastProvider>
    );
}
