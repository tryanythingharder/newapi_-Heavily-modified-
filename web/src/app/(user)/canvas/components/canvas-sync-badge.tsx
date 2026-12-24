"use client";

import { useCanvasStore } from "../stores/use-canvas-store";
import { useUserStore } from "@/stores/use-user-store";

/** 用明确文字区分仅本机草稿、待同步、已同步和保存异常，避免把本机成功误当成跨设备可用。 */
export function CanvasSyncBadge({ projectId }: { projectId: string }) {
    const project = useCanvasStore((state) => state.projects.find((item) => item.id === projectId));
    const conflict = useCanvasStore((state) => state.saveConflicts[projectId]);
    const token = useUserStore((state) => state.token);
    if (!project) return null;
    const label = conflict ? "保存异常" : !token ? "仅本机" : project.dirty || project.revision === undefined ? "待同步" : "已同步";
    const hint = conflict
        ? "保存失败或版本冲突，本地修改仍保留，请查看保存提示。"
        : !token ? "当前未登录主站，修改仅保存在本机浏览器。" : project.dirty || project.revision === undefined ? "本地有尚未写入云端的修改。" : "当前内容已写入云端；跨设备可见仍取决于账号同步设置。";
    return <span title={hint} aria-label={"保存状态：" + label} className="rounded-lg border border-foreground/10 px-2 py-1 text-[11px] text-muted-foreground">{label}</span>;
}
