import { App } from "antd";
import { saveAs } from "file-saver";
import { assertAccountSession, requireAccountSession } from "@/lib/account-scoped-storage";
import { getMediaBlob, setMediaBlob } from "@/services/file-storage";
import { getImageBlob, setImageBlob } from "@/services/image-storage";
import { useCanvasStore, type CanvasProject } from "../stores/use-canvas-store";
import { createJsonBackup, createZipBackup, readCanvasBackup } from "../videvo/backup";

export const canvasBackupAccept = "application/zip,.zip,application/json,.json";

export async function exportCanvasProjects(projects: CanvasProject[], fileName = "无限画布", format: "zip" | "json" = "zip") {
    const session = requireAccountSession();
    const {blob, missing} = format === "zip" ? await createZipBackup(projects, async key => {
        assertAccountSession(session);
        return key.startsWith("image:") ? getImageBlob(key) : await getMediaBlob(key) ?? getImageBlob(key);
    }) : createJsonBackup(projects[0]);
    assertAccountSession(session);
    saveAs(blob, fileName.replace(/[\\/:*?"<>|]/g, "_") + (format === "zip" ? ".zip" : ".canvas.json"));
    return missing;
}

export async function importCanvasBackup(file: File) {
    const session = requireAccountSession();
    const {projects, missing} = await readCanvasBackup(file, (key, data) => {
        assertAccountSession(session);
        return key.startsWith("image:") ? setImageBlob(key, data) : setMediaBlob(key, data);
    });
    assertAccountSession(session);
    const { importProject, updateProject } = useCanvasStore.getState();
    const ids = projects.map(project => {
        const id = importProject(project);
        if (project.stylePreset || project.storageLocation) {
            const settings = {viewport: project.viewport, stylePreset: project.stylePreset, storageLocation: project.storageLocation};
            updateProject(id, settings);
        }
        return id;
    });
    return { ids, missing };
}

export function useCanvasBackup() {
    const { message } = App.useApp();
    async function download(projects: CanvasProject[], format: "zip" | "json" = "zip") {
        try {
            const missing = await exportCanvasProjects(projects, projects.length === 1 ? projects[0].title : `无限画布-${projects.length}个项目`, format);
            if (missing) message.warning(`备份中未包含 ${missing} 项本地或失效素材，恢复时可能需要重新上传`);
            else if (format === "json") message.info("已导出原版画布结构。保存本地素材和助手记录请使用 ZIP");
        } catch (err) {
            message.error(err instanceof Error && err.name !== "ZodError" ? err.message : "导出失败，请检查画布数据");
        }
    }
    async function upload(file?: File) {
        if (!file) return;
        try {
            const {ids, missing} = await importCanvasBackup(file);
            if (missing) message.warning(`已导入 ${ids.length} 个独立副本，缺少 ${missing} 项素材，请重新上传`);
            else message.success(`已导入 ${ids.length} 个画布副本`);
            return ids;
        } catch (err) {
            message.error(err instanceof Error && /[\u4e00-\u9fa5]/.test(err.message) ? err.message : "导入失败，请选择有效的画布 ZIP 或原版 JSON 备份");
        }
    }
    return {download, upload};
}
