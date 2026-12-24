"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { requestCanvasHostNavigation } from "@/components/layout/client-root-init";

/** 只转交主站项目编号，旧原型的本地数据不写入云端。 */
export default function OpenHostCanvas({ origin, projectId }: { origin?: string; projectId?: string }) {
    const [unavailable, setUnavailable] = useState(false);
    useEffect(() => {
        const id = projectId && (/^proj_[a-z0-9_-]{1,59}$/i.test(projectId) || /^local_[a-z0-9_-]{1,59}$/i.test(projectId)) ? projectId : undefined;
        if (window.parent !== window) {
            requestCanvasHostNavigation("canvas", id);
            const timer = window.setTimeout(() => setUnavailable(true), 5000);
            return () => window.clearTimeout(timer);
        }
        const host = process.env.NEXT_PUBLIC_BASE_PATH ? window.location.origin : origin;
        if (host && URL.canParse(host)) {
            const url = new URL("/canvas", host);
            if ((url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password &&
                (url.origin !== window.location.origin || process.env.NEXT_PUBLIC_BASE_PATH)) {
                if (id) url.searchParams.set("id", id);
                window.location.replace(url.href);
                return;
            }
        }
        setUnavailable(true);
    }, [origin, projectId]);
    return <main className="grid min-h-dvh place-content-center gap-4 px-6 text-center">
        <p role="status">{unavailable ? "画布由主站提供，请从主站的画布入口打开。" : "正在打开主站画布…"}</p>
        {unavailable && <Link className="underline" href="/studio">返回创作台</Link>}
    </main>;
}
