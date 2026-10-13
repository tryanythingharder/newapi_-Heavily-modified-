"use client";

import { withBasePath } from "@/lib/base-path";

/**
 * 身份 / 账号配置就绪前的占位外壳。
 *
 * 此前这两处门禁直接渲染 `null`，慢网络下用户看到的是纯白屏，无法判断是在加载还是坏了。
 * 换成品牌化加载态后至少能给出可见反馈；它不读取任何账号数据，因此可以安全地在
 * 身份确认之前渲染。
 */
export function BootstrapShell({ fullscreen = true }: { fullscreen?: boolean }) {
    return (
        <div className={`flex w-full items-center justify-center bg-background text-foreground ${fullscreen ? "h-dvh" : "h-full"}`}>
            <div className="flex flex-col items-center gap-3">
                <span
                    className="size-8 animate-pulse bg-current opacity-30"
                    style={{
                        mask: `url(${withBasePath("/logo.svg")}) center / contain no-repeat`,
                        WebkitMask: `url(${withBasePath("/logo.svg")}) center / contain no-repeat`,
                    }}
                />
                <span className="text-sm opacity-50">正在加载…</span>
            </div>
        </div>
    );
}
