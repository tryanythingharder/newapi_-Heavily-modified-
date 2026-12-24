"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import StudioWorkbench from "../workbench";

export default function StudioWorkbenchPage() {
    return <Suspense fallback={<div className="grid h-full place-items-center text-sm text-muted-foreground">正在准备创作台…</div>}><LegacyEntry /></Suspense>;
}

function LegacyEntry() {
    const router = useRouter();
    const params = useSearchParams();
    const mode = params.get("mode");
    const workId = params.get("workId");
    const targetMode = mode === "video" || mode === "image" ? mode : "image";
    const safeWork = workId && (workId.startsWith("image:") || workId.startsWith("video:") || workId.startsWith("legacy:")) ? workId : undefined;
    const target = "/studio?" + new URLSearchParams({ mode: targetMode, ...(safeWork ? { workId: safeWork } : {}) });
    useEffect(() => { router.replace(mode === "canvas" ? "/studio?mode=canvas" : target, { scroll: false }); }, [mode, target, router]);
    if (mode === "canvas") return <div className="grid h-full place-items-center text-sm text-muted-foreground">正在前往新的工作区…</div>;
    return <StudioWorkbench initialMode={targetMode} redirectLegacy />;
}
