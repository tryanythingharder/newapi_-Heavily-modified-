"use client";

import dynamic from "next/dynamic";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import Link from "next/link";
import { useCanvasStore } from "../stores/use-canvas-store";
import { CanvasNodeType } from "../types";

const FullEditor = dynamic(() => import("./canvas-client-page"), { ssr: false });
const QuickEditor = dynamic(() => import("../videvo/workspace"), { ssr: false });

/** 专属节点或进行中的任务只有完整编辑器能安全处理。 */
function needsFullEditor(project: { pendingAgentRequest?: unknown; nodes: { type: CanvasNodeType; metadata?: { groupId?: string; isBatchRoot?: boolean; status?: string } }[] }) {
    return Boolean(project.pendingAgentRequest) || project.nodes.some((node) =>
        ![CanvasNodeType.Text, CanvasNodeType.Image, CanvasNodeType.Video].includes(node.type) ||
        node.metadata?.groupId || node.metadata?.isBatchRoot ||
        node.metadata?.status === "loading" || node.metadata?.status === "stopping");
}

function Project() {
    const { id } = useParams<{ id: string }>();
    const full = useSearchParams().get("editor") === "full";
    const project = useCanvasStore((s) => s.projects.find((p) => p.id === id));
    // 只在进入时判断一次：助手消费 pendingAgentRequest 后若重新判断，会在会话中途把编辑器换掉。
    const [mode] = useState(() => {
        const current = useCanvasStore.getState().projects.find((p) => p.id === id);
        return full || !current || needsFullEditor(current) ? "full" : "quick";
    });
    if (!project) return <div className="grid h-full place-items-center text-sm"><Link href="/studio">找不到这个项目，返回创作首页</Link></div>;
    return mode === "full" ? <FullEditor /> : <QuickEditor key={id} project={project} />;
}

export default function CanvasPage() {
    return <Suspense><Project /></Suspense>;
}
