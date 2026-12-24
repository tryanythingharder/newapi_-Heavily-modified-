/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
// Shortcuts and selection actions adapted from Canvas Studio's canvas-workspace, 2026-12-15.
import { useEffect, useRef, useState } from "react";
import { Copy, Group, Keyboard, LayoutTemplate, Ungroup, X } from "lucide-react";
import { canvasThemes } from "@/lib/canvas-theme";
import { useThemeStore } from "@/stores/use-theme-store";
import { CanvasNodeType, type ViewportTransform } from "../types";
import { checkLimits, type Graph } from "../videvo/graph";
import { CANVAS_STARTER_TEMPLATES } from "../videvo/lib/templates";
import { alignCanvasNodes, alignLabels, canvasLayoutSelection, fitCanvasNodes, ungroupCanvasNodes, type CanvasAlignMode } from "../utils/canvas-manual";
import { buildCanvasTemplate, duplicateCanvasSelection, templateNames } from "../utils/canvas-manual-graph";

export type CanvasManualEditor = Graph & {
    selectedNodeIds: Set<string>;
    size: { width: number; height: number };
    setNodes: (nodes: Graph["nodes"]) => void;
    setConnections: (connections: Graph["connections"]) => void;
    setSelectedNodeIds: (ids: Set<string>) => void;
    setSelectedConnectionId: (id: null) => void;
    setDialogNodeId: (id: string | null) => void;
    setViewport: (viewport: ViewportTransform) => void;
    createGroupFromSelection: () => unknown;
    toggleAssistant?: () => void;
    disabled?: boolean;
};

const shortcuts = [
    ["选择 / 平移", "V / H"], ["临时切换工具", "空格"], ["查看全部 / 选中", "Shift + 1 / 2"], ["全选", "⌘ / Ctrl + A"],
    ["复制 / 粘贴", "⌘ / Ctrl + C / V"], ["原位创建副本", "⌘ / Ctrl + D"], ["编组", "⌘ / Ctrl + G"], ["解组", "⌘ / Ctrl + Shift + G"],
    ["撤销 / 重做", "⌘ / Ctrl + Z / Y"], ["删除", "Delete / Backspace"], ["取消选择", "Esc"], ["快捷键", "?"],
];

export function CanvasManualControls({ editor, onToolChange }: { editor?: CanvasManualEditor; onToolChange: (tool: "pan" | "select") => void }) {
    const theme = canvasThemes[useThemeStore(state => state.theme)];
    const wrap = useRef<HTMLDivElement>(null);
    const [panel, setPanel] = useState<"shortcuts" | "templates" | null>(null);
    const [error, setError] = useState("");
    const layout = editor && editor.selectedNodeIds.size ? canvasLayoutSelection(editor.nodes, editor.selectedNodeIds) : null;
    const canUngroup = Boolean(layout?.group || layout?.items.some(n => n.metadata?.groupId) || (editor && editor.selectedNodeIds.size > 1 && editor.nodes.some(n => editor.selectedNodeIds.has(n.id) && n.type === CanvasNodeType.Group)));
    const canGroup = Boolean(layout && !canUngroup && layout.items.length > 1);
    const showLayout = Boolean(layout && layout.items.length > 1);

    function apply(result: Graph & { selectedIds: string[] }, append = false, focus = false) {
        if (!editor || editor.disabled) return;
        const next = append ? { nodes: [...editor.nodes, ...result.nodes], connections: [...editor.connections, ...result.connections] } : result;
        try {
            if (append) checkLimits(next);
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : "无法添加节点");
            return;
        }
        setPanel(null);
        setError("");
        editor.setNodes(next.nodes);
        editor.setConnections(next.connections);
        editor.setSelectedNodeIds(new Set(result.selectedIds));
        editor.setSelectedConnectionId(null);
        editor.setDialogNodeId(null);
        const viewport = focus && fitCanvasNodes(result.nodes, editor.size);
        if (viewport) editor.setViewport(viewport);
    }

    function duplicate() {
        if (editor?.selectedNodeIds.size) apply(duplicateCanvasSelection(editor, editor.selectedNodeIds), true);
    }

    function ungroup() {
        if (!editor) return;
        const released = ungroupCanvasNodes(editor.nodes, editor.connections, editor.selectedNodeIds);
        if (released) apply(released);
    }

    useEffect(() => {
        function keydown(event: KeyboardEvent) {
            if (event.defaultPrevented || event.isComposing || event.altKey || editor?.disabled) return;
            const target = event.target instanceof Element ? event.target : null;
            if (target?.closest("input,textarea,select,[contenteditable]:not([contenteditable=false]),[role=textbox],[data-canvas-no-zoom],[data-canvas-agent-panel],audio,video,.ant-popover,.ant-dropdown,.ant-select-dropdown") || document.querySelector('[role="dialog"][aria-modal="true"]:not([aria-hidden="true"])')) return;
            const mod = event.ctrlKey || event.metaKey;
            const key = event.key.toLowerCase();
            let action: (() => void) | undefined;
            if (!mod && (key === "?" || (event.shiftKey && event.code === "Slash"))) action = () => setPanel(current => current === "shortcuts" ? null : "shortcuts");
            else if (event.key === "Escape" && (panel || error)) action = () => { setPanel(null); setError(""); };
            else if (!mod && !event.shiftKey && (key === "h" || key === "v")) action = () => onToolChange(key === "h" ? "pan" : "select");
            else if (editor && !mod && event.shiftKey && (["Digit1", "Digit2"].includes(event.code) || key === "!" || key === "@")) {
                const selection = event.code === "Digit2" || key === "@";
                const nodes = editor.nodes.filter(node => (!selection || editor.selectedNodeIds.has(node.id)) && (!node.metadata?.batchRootId || editor.nodes.find(root => root.id === node.metadata?.batchRootId)?.metadata?.imageBatchExpanded));
                const viewport = fitCanvasNodes(nodes, editor.size);
                if (viewport) action = () => editor.setViewport(viewport);
            } else if (mod && !event.shiftKey && key === "d" && editor?.selectedNodeIds.size) action = duplicate;
            else if (mod && event.shiftKey && key === "g" && editor) action = ungroup;
            else if (mod && key === "/" && editor?.toggleAssistant) action = editor.toggleAssistant;
            if (!action) return;
            event.preventDefault();
            event.stopImmediatePropagation();
            if (!event.repeat) action();
        }
        const closeOutside = (event: PointerEvent) => {
            if (!wrap.current?.contains(event.target as Node)) { setPanel(null); setError(""); }
        };
        window.addEventListener("keydown", keydown, true);
        document.addEventListener("pointerdown", closeOutside);
        return () => {
            window.removeEventListener("keydown", keydown, true);
            document.removeEventListener("pointerdown", closeOutside);
        };
    });

    const panelStyle = { background: theme.toolbar.panel, borderColor: theme.toolbar.border, color: theme.toolbar.item };
    const button = "inline-flex h-8 min-w-8 shrink-0 items-center justify-center gap-1 rounded-lg px-1 text-xs hover:opacity-70 disabled:opacity-30";
    if (editor?.disabled) return null;
    return (
        <div ref={wrap} className="flex items-center gap-1">
            {editor && <button type="button" className={button} title="插入模板" aria-label="插入模板" aria-expanded={panel === "templates"} onClick={() => setPanel(panel === "templates" ? null : "templates")}><LayoutTemplate className="size-4.5" /></button>}
            <button type="button" className={button} title="快捷键 (?)" aria-label="快捷键" aria-expanded={panel === "shortcuts"} onClick={() => setPanel(panel === "shortcuts" ? null : "shortcuts")}><Keyboard className="size-4.5" /></button>
            {error ? <button type="button" role="alert" className="absolute bottom-[72px] left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-xl border p-3 text-sm" style={panelStyle} onClick={() => setError("")}>{error}<X className="size-4" /></button> : panel ? (
                <div className="thin-scrollbar absolute bottom-[72px] left-1/2 z-30 max-h-[calc(100dvh-110px)] w-72 -translate-x-1/2 overflow-y-auto rounded-xl border p-3 text-sm shadow-lg" style={panelStyle}>
                    <div className="mb-2 flex items-center justify-between font-medium">{panel === "templates" ? "插入模板" : "画布快捷键"}<button type="button" aria-label="关闭" onClick={() => setPanel(null)}><X className="size-4" /></button></div>
                    {panel === "templates" && editor ? CANVAS_STARTER_TEMPLATES.map(({ id }) => (
                        <button type="button" className="block h-9 w-full rounded-lg px-1 text-left hover:opacity-70" key={id} onClick={() => apply(buildCanvasTemplate(id, editor.nodes), true, true)}>{templateNames[id]}</button>
                    )) : shortcuts.map(([name, keys]) => <div key={name} className="flex h-7 items-center justify-between text-xs"><span>{name}</span><kbd className="opacity-70">{keys}</kbd></div>)}
                </div>
            ) : editor && (showLayout || canUngroup) ? (
                <div role="toolbar" aria-label="选区操作" className="thin-scrollbar absolute bottom-[72px] left-1/2 flex max-w-full -translate-x-1/2 items-center gap-1 overflow-x-auto rounded-xl border px-2 py-1 shadow-md" style={panelStyle}>
                    {showLayout && (Object.keys(alignLabels) as CanvasAlignMode[]).map(mode => (
                        <button key={mode} type="button" className={button} disabled={mode.startsWith("distribute") && (layout?.items.length ?? 0) < 3} onClick={() => editor.setNodes(alignCanvasNodes(editor.nodes, editor.selectedNodeIds, mode))}>{alignLabels[mode]}</button>
                    ))}
                    {canGroup && <button type="button" className={button} onClick={() => editor.createGroupFromSelection()}><Group className="size-4" />编组</button>}
                    {canUngroup && <button type="button" className={button} onClick={ungroup}><Ungroup className="size-4" />解组</button>}
                    <button type="button" className={button} onClick={duplicate}><Copy className="size-4" />创建副本</button>
                </div>
            ) : null}
        </div>
    );
}
