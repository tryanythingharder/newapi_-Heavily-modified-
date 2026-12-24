"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import StudioWorkbench from "./workbench";

export default function StudioPage() {
    return <Suspense fallback={<div className="grid h-full place-items-center text-sm">正在准备创作台…</div>}><StudioEntry /></Suspense>;
}

function StudioEntry() {
    const params = useSearchParams();
    const router = useRouter();
    const legacyCanvas = params.get("mode") === "canvas";
    useEffect(() => {
        if (legacyCanvas) router.replace("/canvas");
    }, [legacyCanvas, router]);
    if (legacyCanvas) return <div className="grid h-full place-items-center text-sm">正在前往画布…</div>;
    return <StudioWorkbench />;
}
