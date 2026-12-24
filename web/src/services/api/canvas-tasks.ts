import type { CanvasProject } from "@/app/(user)/canvas/stores/use-canvas-store";
import { ApiRequestError, apiGet, apiPost } from "@/services/api/request";
import { useUserStore } from "@/stores/use-user-store";

export async function listCanvasProjects(token: string) {
    return apiGet<CanvasProject[]>("/api/v1/canvas/projects", undefined, token);
}

function projectPayload({ dirty: _dirty, ...project }: CanvasProject) {
    return project;
}

export async function saveCanvasProject(
    token: string,
    project: CanvasProject,
) {
    return apiPost<CanvasProject>(
        "/api/v1/canvas/projects",
        { data: projectPayload(project) },
        token,
    );
}

export async function syncCanvasProjects(
    token: string,
    projects: CanvasProject[],
) {
    return apiPost<CanvasProject[]>(
        "/api/v1/canvas/projects/sync",
        { projects: projects.map(projectPayload) },
        token,
    );
}

export async function stopCanvasTask(kind: "image" | "video" | "audio", id: string, workflow: boolean, source: "canvas" | "video-workbench" = "canvas") {
    const token = useUserStore.getState().token;
    if (!token) throw new Error("请先登录后再停止云端任务");
    return apiPost<{ stopped: boolean }>("/api/v1/canvas/tasks/stop", { kind, id, workflow, source }, token);
}

export type CanvasProjectConflict = { id: string; revision?: number | null; deleted?: boolean };
export function canvasProjectConflict(error: unknown): CanvasProjectConflict | null {
    if (!(error instanceof ApiRequestError) || (error.status !== 409 && error.code !== 409)) return null;
    const data = error.data as Partial<CanvasProjectConflict> | undefined;
    if (!data || typeof data.id !== "string") return null;
    return { id: data.id, revision: data.revision ?? null, deleted: Boolean(data.deleted) };
}

export async function deleteCanvasProjects(ids: string[], revisions?: Record<string, number | undefined>) {
    const token = useUserStore.getState().token;
    const projectIds = Array.from(
        new Set(ids.map((id) => id.trim()).filter(Boolean)),
    );
    if (!token || !projectIds.length) return;
    return apiPost<{ deleted: boolean }>(
        "/api/v1/canvas/projects/delete",
        { ids: projectIds, revisions: Object.fromEntries(projectIds.filter((id) => revisions?.[id] !== undefined).map((id) => [id, revisions?.[id]])) },
        token,
    );
}
