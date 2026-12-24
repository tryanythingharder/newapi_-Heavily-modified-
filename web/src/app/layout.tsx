import type { Metadata } from "next";
import Script from "next/script";
import { AntdRegistry } from "@ant-design/nextjs-registry";
import { AppProviders } from "@/components/layout/app-providers";
import "antd/dist/reset.css";
import "./globals.css";
import React from "react";

export const metadata: Metadata = {
    title: "New API 创作台",
    description: "创作图片、视频和电商套图，管理本机画布与素材。",
};

export default function RootLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    return (
        <html lang="zh-CN" suppressHydrationWarning className="font-sans">
            <body
                className="bg-background text-foreground antialiased"
                style={{
                    fontFamily: '"SF Pro Display","SF Pro Text","PingFang SC","Microsoft YaHei","Helvetica Neue",sans-serif',
                }}
            >
                <Script
                    id="theme-script"
                    strategy="beforeInteractive"
                    dangerouslySetInnerHTML={{
                        __html: `(function(){var t="light";try{if(window.parent!==window&&window.parent.location.origin===location.origin){t=window.parent.document.documentElement.classList.contains("dark")?"dark":"light"}else{var s=JSON.parse(localStorage.getItem("infinite-canvas:theme_preference_v3")||"{}");var p=s&&s.state;if(p&&p.hasPreference===true&&p.theme==="dark")t="dark"}}catch(e){}document.documentElement.classList.toggle("dark",t==="dark");document.documentElement.style.colorScheme=t})()`,
                    }}
                />
                <AntdRegistry>
                    <AppProviders>{children}</AppProviders>
                </AntdRegistry>
            </body>
        </html>
    );
}
