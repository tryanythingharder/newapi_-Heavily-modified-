"use client";

import type { ReactNode } from "react";
import { useEffect } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { App, ConfigProvider } from "antd";
import zhCN from "antd/locale/zh_CN";

import { ClientRootInit } from "@/components/layout/client-root-init";
import { getAntThemeConfig } from "@/lib/app-theme";
import { studioTheme, useThemeStore } from "@/stores/use-theme-store";

// 只有管理员后台用到 @ant-design/pro-components，按需加载避免它进入所有页面的初始 chunk。
// 不设 ssr:false，保留后台页面的服务端渲染（该 Provider 本身是 SSR 安全的）。
const AdminProProvider = dynamic(() => import("@/components/layout/admin-pro-provider"));

const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            staleTime: 30_000,
            retry: false,
            refetchOnWindowFocus: false,
        },
    },
});

export function AppProviders({ children }: { children: ReactNode }) {
    const pathname = usePathname();
    const theme = useThemeStore(studioTheme);
    const dark = theme === "dark";
    const isAdminArea = pathname === "/admin" || pathname.startsWith("/admin/");

    useEffect(() => {
        document.documentElement.classList.toggle("dark", dark);
        document.documentElement.style.colorScheme = theme;
    }, [dark, theme]);

    const content = (
        <App>
            <QueryClientProvider client={queryClient}>
                <ClientRootInit>{children}</ClientRootInit>
            </QueryClientProvider>
        </App>
    );

    return (
        <ConfigProvider locale={zhCN} theme={getAntThemeConfig(dark)}>
            {isAdminArea ? <AdminProProvider dark={dark}>{content}</AdminProProvider> : content}
        </ConfigProvider>
    );
}
