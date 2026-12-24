"use client";

/*
 * Canvas Studio Next — prototype rebuilt for infinite-canvas, 2026-12-16.
 * Workspace structure and interaction adapted from videvo-canvas-source Canvas Studio
 * (canvas-workspace.tsx / floating-chrome.tsx / selection-prompt-bar.tsx; Copyright (C)
 * 2023-2026 QuantumNous, AGPL-3.0-or-later; see project NOTICE). Prototype only:
 * no paid model requests are sent and edits persist to localStorage per project.
 */

import "@xyflow/react/style.css";
import "./studio-next.css";

import {
    Background,
    BackgroundVariant,
    MiniMap,
    ReactFlow,
    ReactFlowProvider,
    SelectionMode,
    useReactFlow,
    useViewport,
    type Connection,
    type Node,
    type NodeChangeset,
} from "@xyflow/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
    ArrowLeft,
    Image as ImageIcon,
    Loader2,
    Plus,
    Trash2,
    Type,
    Upload,
    Video,
} from "lucide-react";

import { useCanvasStore } from "../stores/use-canvas-store";
import { buildAgentReply } from "./agent";
import { sanitizeFileName, truncateText } from "./format";
import { AGENT_MODELS, IMAGE_MODELS, VIDEO_MODELS, findModelName, pickThumbPreset } from "./presets";
import { addLegacyStudioProject, createStudioProject, deleteStudioProject, duplicateStudioProject, exportStudioProject, getStudioProject, renameStudioProject, updateStudioProject, useStudioStore } from "./proto-store";
import { NODE_SIZE, STUDIO_TEMPLATES, buildTemplateGraph, createStudioId, initialChatMessage } from "./templates";
import type { StudioBackgroundMode, StudioChatMessage, StudioEdge, StudioNode, StudioProject, StudioTemplateId, StudioThumbPreset } from "./types";
import { AgentDrawer, LibraryDrawer, type LibraryAsset } from "./components/SidePanels";
import { studioEdgeTypes, type StudioFlowEdge } from "./components/FlowEdge";
import { studioNodeTypes, type StudioFlowNode } from "./components/FlowNodes";
import { AgentPill, BottomDock, ToolRail, TopBar, ZoomCluster, type TopBarTask } from "./components/FloatingChrome";
import { FullscreenStage } from "./components/FullscreenStage";
import { StudioModal } from "./components/Modal";
import { PromptBar, type PromptGenerateOptions } from "./components/PromptBar";

type GraphSnapshot = { nodes: StudioNode[]; edges: StudioEdge[] };
type RenameState = { type: "project" | "node"; nodeId?: string; value: string } | null;
type QuickMenuState = { screenX: number; screenY: number; flowX: number; flowY: number } | null;

const BACK_GROUPS: Array<{ id: StudioBackgroundMode; next: StudioBackgroundMode }> = [
    { id: "dots", next: "lines" },
    { id: "lines", next: "blank" },
    { id: "blank", next: "dots" },
];

const GEN_THUMBS: StudioThumbPreset[] = ["dune", "ocean", "neon", "studio", "forest", "ice", "rose", "ember"];
/** xyflow v13 padding accepts CSS-like units; keep clear of the top bar, rail and prompt bar. */
const FIT_VIEW_PADDING = { top: "10%" as const, bottom: "22%" as const, left: "16%" as const, right: "16%" as const };
const MAX_INLINE_UPLOAD_BYTES = 900 * 1024;
const HISTORY_LIMIT = 40;

type RectSpot = { x: number; y: number; width: number; height: number };

function rectsOverlap(a: RectSpot, b: RectSpot, gap: number): boolean {
    return a.x < b.x + b.width + gap && a.x + a.width + gap > b.x && a.y < b.y + b.height + gap && a.y + a.height + gap > b.y;
}

/** Candidate slots around the selected cards: right, below, above, left, then farther rows. */
function placementCandidates(anchor: RectSpot, size: { width: number; height: number }): Array<{ x: number; y: number }> {
    const gap = 112;
    return [
        { x: anchor.x + anchor.width + gap, y: anchor.y },
        { x: anchor.x, y: anchor.y + anchor.height + gap - 28 },
        { x: anchor.x, y: anchor.y - size.height - gap - 24 },
        { x: anchor.x - size.width - gap, y: anchor.y },
        { x: anchor.x + anchor.width + gap + size.width + 56, y: anchor.y },
        { x: anchor.x + anchor.width + gap, y: anchor.y + anchor.height + gap - 28 },
        { x: anchor.x, y: anchor.y + anchor.height + gap - 28 + size.height + 56 },
    ];
}

function findFreeSpot(anchor: RectSpot, size: { width: number; height: number }, occupied: RectSpot[], gap = 36): { x: number; y: number } {
    const candidates = placementCandidates(anchor, size);
    for (const candidate of candidates) {
        const rect = { x: candidate.x, y: candidate.y, width: size.width, height: size.height };
        if (!occupied.some((node) => rectsOverlap(rect, node, gap))) return candidate;
    }
    return candidates[0];
}

/** Free slot near a point (viewport center), spiralling outward so new cards never cover existing ones. */
function findFreeSpotNear(center: { x: number; y: number }, size: { width: number; height: number }, occupied: RectSpot[], gap = 30): { x: number; y: number } {
    const offsets: Array<[number, number]> = [[0, 0], [1, 0], [-1, 0], [0, -1], [0, 1], [1, -1], [-1, -1], [1, 1], [-1, 1], [0, 2], [2, 0], [-2, 0], [0, -2]];
    const stepX = size.width + 44;
    const stepY = size.height + 44;
    for (const [ox, oy] of offsets) {
        const spot = { x: center.x - size.width / 2 + ox * stepX, y: center.y - size.height / 2 + oy * stepY };
        if (!occupied.some((node) => rectsOverlap({ x: spot.x, y: spot.y, ...size }, node, gap))) return spot;
    }
    return { x: center.x - size.width / 2, y: center.y - size.height / 2 };
}

function cloneNode(node: StudioNode): StudioNode {
    return { ...node };
}

function cloneEdge(edge: StudioEdge): StudioEdge {
    return { ...edge };
}

function readFileAsDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
        reader.onerror = () => reject(new Error("read failed"));
        reader.readAsDataURL(file);
    });
}

function isImageFile(file: File): boolean {
    return file.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|avif)$/i.test(file.name);
}

function isVideoFile(file: File): boolean {
    return file.type.startsWith("video/") || /\.(mp4|mov|webm|mkv|m4v)$/i.test(file.name);
}

function generatedImageSize(ratioId: string): { width: number; height: number } {
    switch (ratioId) {
        case "16:9":
            return { width: 340, height: 220 };
        case "9:16":
            return { width: 220, height: 320 };
        case "4:3":
            return { width: 320, height: 250 };
        case "3:4":
            return { width: 250, height: 320 };
        default:
            return { width: 280, height: 280 };
    }
}

function generatedVideoSize(ratioId: string): { width: number; height: number } {
    switch (ratioId) {
        case "9:16":
            return { width: 220, height: 360 };
        case "4:3":
            return { width: 340, height: 260 };
        case "3:4":
            return { width: 250, height: 320 };
        case "1:1":
            return { width: 300, height: 300 };
        default:
            return { width: 360, height: 220 };
    }
}

function buildBlankNode(kind: "text" | "image" | "video", index: number, x: number, y: number): StudioNode {
    const size = NODE_SIZE[kind];
    if (kind === "text") {
        return {
            id: createStudioId("text"),
            kind: "text",
            title: "文本卡片",
            x,
            y,
            width: size.width,
            height: size.height,
            status: "done",
            text: "",
            tag: "Text",
        };
    }
    return {
        id: createStudioId(kind),
        kind,
        title: kind === "image" ? "图片卡片" : "视频卡片",
        x,
        y,
        width: size.width,
        height: size.height,
        status: "idle",
        thumb: GEN_THUMBS[index % GEN_THUMBS.length] ?? "mono",
        prompt: "",
        tag: kind === "image" ? "Image" : "Video",
        model: kind === "image" ? IMAGE_MODELS[0].id : VIDEO_MODELS[0].id,
        ratioId: kind === "image" ? "4:3" : "16:9",
        duration: kind === "video" ? 8 : undefined,
    };
}

const MINIMAP_COLORS: Record<StudioNode["kind"], string> = {
    text: "#8a8a8a",
    image: "#d4d4d8",
    video: "#38bdf8",
    audio: "#a78bfa",
};

export default function StudioWorkspace({ projectId }: { projectId: string }) {
    return (
        <ReactFlowProvider>
            <WorkspaceLoader projectId={projectId} />
        </ReactFlowProvider>
    );
}

function WorkspaceLoader({ projectId }: { projectId: string }) {
    const store = useStudioStore();
    const legacyHydrated = useCanvasStore((state) => state.hydrated);
    const legacyProject = useCanvasStore((state) => state.projects.find((item) => item.id === projectId));
    const project = store.projects.find((item) => item.id === projectId);
    const adoptedRef = useRef(false);

    useEffect(() => {
        if (!store.hydrated || project || adoptedRef.current) return;
        if (!legacyHydrated || !legacyProject) return;
        adoptedRef.current = true;
        addLegacyStudioProject(legacyProject as unknown as Parameters<typeof addLegacyStudioProject>[0], projectId);
    }, [store.hydrated, project, legacyHydrated, legacyProject, projectId]);

    if (!store.hydrated || (!project && !legacyHydrated)) {
        return (
            <FullscreenStage className="cs-root canvas-studio cs-workspace-state" ariaLabel="正在打开画布">
                <Loader2 size={22} className="cs-spin" aria-hidden="true" />
                <p>正在打开画布…</p>
            </FullscreenStage>
        );
    }

    if (!project) {
        return (
            <FullscreenStage className="cs-root canvas-studio cs-workspace-state" ariaLabel="找不到画布">
                <div className="cs-notfound">
                    <p className="cs-kicker">CANVAS NOT FOUND</p>
                    <h1>找不到这张画布</h1>
                    <p>它可能已被删除，或保存在另一个账号的旧画布缓存中。</p>
                    <Link href="/canvas" className="cs-btn cs-btn-primary">
                        <ArrowLeft size={15} strokeWidth={1.8} aria-hidden="true" />
                        <span>返回画布库</span>
                    </Link>
                </div>
            </FullscreenStage>
        );
    }

    return <Editor key={project.id} project={project} />;
}

function Editor({ project }: { project: StudioProject }) {
    const router = useRouter();
    const flow = useReactFlow<StudioFlowNode, StudioFlowEdge>();
    const { zoom } = useViewport();
    const store = useStudioStore();

    const projectId = project.id;
    const latestRef = useRef(project);
    latestRef.current = project;
    const currentProject = useCallback(() => getStudioProject(projectId) ?? latestRef.current, [projectId]);

    const wrapperRef = useRef<HTMLDivElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const timersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
    const mountedRef = useRef(true);

    const [toast, setToast] = useState<string | null>(null);
    const showToast = useCallback((message: string) => {
        if (!mountedRef.current) return;
        setToast(message);
        if (toastTimer.current) clearTimeout(toastTimer.current);
        toastTimer.current = setTimeout(() => {
            if (mountedRef.current) setToast(null);
        }, 2800);
    }, []);

    const [tool, setTool] = useState<"select" | "pan">("select");
    const [selectedIds, setSelectedIds] = useState<string[]>(() =>
        (project.selectedIds ?? []).filter((id) => project.nodes.some((node) => node.id === id)),
    );
    const selectedIdsRef = useRef(selectedIds);
    selectedIdsRef.current = selectedIds;
    const selectNodes = useCallback((ids: string[]) => {
        selectedIdsRef.current = ids;
        setSelectedIds(ids);
    }, []);
    const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
    const selectedEdgeRef = useRef(selectedEdgeId);
    selectedEdgeRef.current = selectedEdgeId;

    const [railCollapsed, setRailCollapsed] = useState(false);
    const [drawer, setDrawer] = useState<"agent" | "library" | null>(null);
    const [libraryTab, setLibraryTab] = useState<"canvas" | "library">("library");
    const [quickMenu, setQuickMenu] = useState<QuickMenuState>(null);
    const quickMenuRef = useRef(quickMenu);
    quickMenuRef.current = quickMenu;
    const [renameState, setRenameState] = useState<RenameState>(null);
    const [deleteProjectOpen, setDeleteProjectOpen] = useState(false);
    const [shortcutsOpen, setShortcutsOpen] = useState(false);
    const [agentPending, setAgentPending] = useState(false);
    const [agentModelId, setAgentModelId] = useState(AGENT_MODELS[0].id);

    const historyRef = useRef<{ past: GraphSnapshot[]; future: GraphSnapshot[] }>({ past: [], future: [] });
    const [historyTick, setHistoryTick] = useState(0);
    void historyTick;
    const canUndo = historyRef.current.past.length > 0;
    const canRedo = historyRef.current.future.length > 0;

    const snapshotGraph = useCallback((): GraphSnapshot => {
        const current = currentProject();
        return { nodes: current.nodes.map(cloneNode), edges: current.edges.map(cloneEdge) };
    }, [currentProject]);

    const checkpoint = useCallback(() => {
        const history = historyRef.current;
        history.past = [...history.past.slice(-(HISTORY_LIMIT - 1)), snapshotGraph()];
        history.future = [];
        setHistoryTick((tick) => tick + 1);
    }, [snapshotGraph]);

    const applyGraph = useCallback((graph: GraphSnapshot) => {
        updateStudioProject(projectId, {
            nodes: graph.nodes.map(cloneNode),
            edges: graph.edges.map(cloneEdge),
        });
        const ids = selectedIdsRef.current.filter((id) => graph.nodes.some((node) => node.id === id));
        selectNodes(ids);
        setSelectedEdgeId(null);
        setHistoryTick((tick) => tick + 1);
    }, [projectId, selectNodes]);

    const undo = useCallback(() => {
        const history = historyRef.current;
        const previous = history.past[history.past.length - 1];
        if (!previous) return;
        history.past = history.past.slice(0, -1);
        history.future = [...history.future, snapshotGraph()];
        applyGraph(previous);
    }, [applyGraph, snapshotGraph]);

    const redo = useCallback(() => {
        const history = historyRef.current;
        const next = history.future[history.future.length - 1];
        if (!next) return;
        history.future = history.future.slice(0, -1);
        history.past = [...history.past, snapshotGraph()];
        applyGraph(next);
    }, [applyGraph, snapshotGraph]);

    const schedule = useCallback((callback: () => void, delay: number) => {
        const timer = setTimeout(() => {
            timersRef.current.delete(timer);
            callback();
        }, delay);
        timersRef.current.add(timer);
        return timer;
    }, []);

    // Mount lifecycle: complete stale "generating" nodes left by a previous visit / unmount.
    useEffect(() => {
        mountedRef.current = true;
        const stale = currentProject().nodes.filter((node) => node.status === "generating").map((node) => node.id);
        if (stale.length) {
            schedule(() => {
                const latest = currentProject();
                const nodes = latest.nodes.map((node) => (stale.includes(node.id) && node.status === "generating" ? { ...node, status: "done" as const } : node));
                updateStudioProject(projectId, { nodes });
            }, 900);
        }
        return () => {
            mountedRef.current = false;
            if (toastTimer.current) clearTimeout(toastTimer.current);
            timersRef.current.forEach((timer) => clearTimeout(timer));
            timersRef.current.clear();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Initial framing: fit the whole graph on desktop; on tablet / phone keep cards readable by
    // centering the selected card at a usable zoom (the fit button still shows the full overview).
    useEffect(() => {
        const nodes = latestRef.current.nodes;
        if (!nodes.length) return;
        const timer = setTimeout(() => {
            const width = wrapperRef.current?.clientWidth || window.innerWidth;
            const initialIds = latestRef.current.selectedIds ?? [];
            const focus = initialIds.map((id) => nodes.find((node) => node.id === id)).find((node): node is StudioNode => Boolean(node)) ?? nodes[0];
            if (width < 900 && focus) {
                void flow.setCenter(focus.x + focus.width / 2, focus.y + focus.height / 2, {
                    zoom: width < 480 ? 0.66 : 0.62,
                    duration: 0,
                });
                return;
            }
            void flow.fitView({ padding: FIT_VIEW_PADDING, duration: 0, maxZoom: 1 });
        }, 100);
        return () => clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const fitView = useCallback(() => {
        void flow.fitView({ padding: FIT_VIEW_PADDING, duration: 320, maxZoom: 1 });
    }, [flow]);

    const getViewportCenterFlow = useCallback((): { x: number; y: number } => {
        const rect = wrapperRef.current?.getBoundingClientRect();
        if (!rect) return { x: 0, y: 0 };
        return flow.screenToFlowPosition({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
    }, [flow]);

    const selectTool = useCallback((next: "select" | "pan") => {
        setTool(next);
        setQuickMenu(null);
    }, []);

    const addNodeAt = useCallback((kind: "text" | "image" | "video", flowPos?: { x: number; y: number }) => {
        checkpoint();
        const latest = currentProject();
        const size = NODE_SIZE[kind];
        let x: number;
        let y: number;
        if (flowPos) {
            x = flowPos.x - size.width / 2;
            y = flowPos.y - size.height / 2;
        } else {
            const center = getViewportCenterFlow();
            const occupied = latest.nodes.map((item) => ({ x: item.x, y: item.y, width: item.width, height: item.height }));
            const spot = findFreeSpotNear(center, size, occupied);
            x = spot.x;
            y = spot.y;
        }
        const node = buildBlankNode(kind, latest.nodes.length, x, y);
        updateStudioProject(projectId, { nodes: [...latest.nodes, node], edges: latest.edges });
        setSelectedEdgeId(null);
        selectNodes([node.id]);
        setQuickMenu(null);
        if (!flowPos) void flow.setCenter(node.x + node.width / 2, node.y + node.height / 2, { zoom, duration: 300 });
        showToast(kind === "text" ? "已添加文本卡片，可直接输入内容" : `已添加${kind === "image" ? "图片" : "视频"}占位卡片，可在底部提示词条模拟生成`);
    }, [checkpoint, currentProject, flow, getViewportCenterFlow, projectId, selectNodes, showToast, zoom]);

    const deleteNodes = useCallback((ids: string[]) => {
        const targets = new Set(ids);
        if (!targets.size) return;
        checkpoint();
        const latest = currentProject();
        const remaining = latest.nodes.filter((node) => !targets.has(node.id));
        const edges = latest.edges.filter((edge) => !targets.has(edge.source) && !targets.has(edge.target));
        updateStudioProject(projectId, { nodes: remaining, edges });
        const nextSelected = selectedIdsRef.current.filter((id) => !targets.has(id));
        selectNodes(nextSelected);
        if (selectedEdgeRef.current && !edges.some((edge) => edge.id === selectedEdgeRef.current)) setSelectedEdgeId(null);
        showToast(`已删除 ${ids.length} 张卡片，可按 ⌘Z 撤销`);
    }, [checkpoint, currentProject, projectId, selectNodes, showToast]);

    const duplicateNode = useCallback((id: string) => {
        const latest = currentProject();
        const source = latest.nodes.find((node) => node.id === id);
        if (!source) return;
        checkpoint();
        const copy: StudioNode = {
            ...cloneNode(source),
            id: createStudioId(source.kind),
            title: `${source.title} 副本`.slice(0, 120),
            x: source.x + 56,
            y: source.y + 56,
            status: source.status === "generating" ? "idle" : source.status,
        };
        updateStudioProject(projectId, { nodes: [...latest.nodes, copy] });
        setSelectedEdgeId(null);
        selectNodes([copy.id]);
        showToast("已复制卡片");
    }, [checkpoint, currentProject, projectId, selectNodes, showToast]);

    const requestRenameNode = useCallback((id: string) => {
        const node = currentProject().nodes.find((item) => item.id === id);
        if (node) setRenameState({ type: "node", nodeId: node.id, value: node.title });
    }, [currentProject]);

    const textCheckpointRef = useRef<{ id: string; at: number }>({ id: "", at: 0 });
    const handleTextChange = useCallback((id: string, value: string) => {
        const now = Date.now();
        if (textCheckpointRef.current.id !== id || now - textCheckpointRef.current.at > 1400) {
            checkpoint();
            textCheckpointRef.current = { id, at: now };
        }
        const latest = currentProject();
        updateStudioProject(projectId, {
            nodes: latest.nodes.map((node) => (node.id === id ? { ...node, text: value } : node)),
        }, { touch: true });
    }, [checkpoint, currentProject, projectId]);

    const onNodeDragStart = useCallback(() => {
        checkpoint();
    }, [checkpoint]);

    const onNodeDragStop = useCallback((_event: MouseEvent | TouchEvent, _node: StudioFlowNode, dragged: StudioFlowNode[]) => {
        const latest = currentProject();
        const positions = new Map(dragged.map((item) => [item.id, item.position]));
        let changed = false;
        const nodes = latest.nodes.map((node) => {
            const position = positions.get(node.id);
            if (!position) return node;
            if (Math.abs(position.x - node.x) < 0.01 && Math.abs(position.y - node.y) < 0.01) return node;
            changed = true;
            return { ...node, x: position.x, y: position.y };
        });
        if (changed) updateStudioProject(projectId, { nodes });
    }, [currentProject, projectId]);

    const handleNodesChange = useCallback((changes: NodeChangeset<StudioFlowNode>) => {
        let selectionChanged = false;
        const nextSelected = new Set(selectedIdsRef.current);
        const positions = new Map<string, { x: number; y: number }>();
        for (const change of changes) {
            if (change.type === "select") {
                selectionChanged = true;
                if (change.selected) nextSelected.add(change.id);
                else nextSelected.delete(change.id);
            } else if (change.type === "position" && change.position) {
                positions.set(change.id, change.position);
            }
        }
        if (selectionChanged) {
            const ids = Array.from(nextSelected);
            if (ids.length) setSelectedEdgeId(null);
            selectNodes(ids);
        }
        if (positions.size) {
            const latest = currentProject();
            const nodes = latest.nodes.map((node) => {
                const position = positions.get(node.id);
                return position ? { ...node, x: position.x, y: position.y } : node;
            });
            updateStudioProject(projectId, { nodes });
        }
    }, [currentProject, projectId, selectNodes]);

    const handleConnect = useCallback((connection: Connection) => {
        if (!connection.source || !connection.target || connection.source === connection.target) return;
        const latest = currentProject();
        const source = connection.source;
        const target = connection.target;
        if (latest.edges.some((edge) => edge.source === source && edge.target === target)) {
            showToast("这两张卡片已经连接过了");
            return;
        }
        checkpoint();
        const edge: StudioEdge = { id: createStudioId("edge"), source, target, role: "reference" };
        updateStudioProject(projectId, { edges: [...latest.edges, edge] });
        showToast("已连接卡片；选中连线可删除");
    }, [checkpoint, currentProject, projectId, showToast]);

    const deleteEdge = useCallback((edgeId: string) => {
        const latest = currentProject();
        if (!latest.edges.some((edge) => edge.id === edgeId)) return;
        checkpoint();
        updateStudioProject(projectId, { edges: latest.edges.filter((edge) => edge.id !== edgeId) });
        setSelectedEdgeId(null);
        showToast("已删除连线");
    }, [checkpoint, currentProject, projectId, showToast]);

    const finishGenerating = useCallback((ids: string[]) => {
        const latest = currentProject();
        const target = new Set(ids);
        if (!latest.nodes.some((node) => target.has(node.id) && node.status === "generating")) return;
        const nodes = latest.nodes.map((node) => (target.has(node.id) && node.status === "generating" ? { ...node, status: "done" as const } : node));
        updateStudioProject(projectId, { nodes });
        showToast(`原型演示：已模拟完成 ${ids.length} 个节点，可继续拖拽、连线或撤销`);
    }, [currentProject, projectId, showToast]);

    const handleGenerate = useCallback((options: PromptGenerateOptions) => {
        const latest = currentProject();
        if (latest.nodes.some((node) => node.status === "generating")) {
            showToast("已有节点在模拟生成中，请稍候");
            return;
        }
        checkpoint();
        const sources = selectedIdsRef.current
            .map((id) => latest.nodes.find((node) => node.id === id))
            .filter((node): node is StudioNode => Boolean(node));
        const size = options.kind === "video" ? generatedVideoSize(options.ratioId) : generatedImageSize(options.ratioId);
        const count = Math.min(4, Math.max(1, options.count));
        const occupied: RectSpot[] = latest.nodes.map((node) => ({ x: node.x, y: node.y, width: node.width, height: node.height }));
        const anchor: RectSpot | null = sources.length
            ? (() => {
                const left = Math.min(...sources.map((node) => node.x));
                const top = Math.min(...sources.map((node) => node.y));
                const right = Math.max(...sources.map((node) => node.x + node.width));
                const bottom = Math.max(...sources.map((node) => node.y + node.height));
                return { x: left, y: top, width: right - left, height: bottom - top };
            })()
            : null;
        const created: StudioNode[] = [];
        for (let index = 0; index < count; index += 1) {
            const title = count === 1
                ? `${options.kind === "video" ? "模拟视频" : "模拟图片"} · ${truncateText(options.prompt, 10)}`
                : `${options.kind === "video" ? "模拟视频" : "模拟图片"} ${index + 1} · ${truncateText(options.prompt, 8)}`;
            let spot: { x: number; y: number };
            if (anchor) {
                spot = findFreeSpot(anchor, size, occupied);
            } else {
                const center = getViewportCenterFlow();
                spot = findFreeSpot({ x: center.x - size.width / 2, y: center.y - size.height / 2, width: size.width, height: size.height }, size, occupied);
            }
            occupied.push({ x: spot.x, y: spot.y, width: size.width, height: size.height });
            created.push({
                id: createStudioId(options.kind),
                kind: options.kind,
                title,
                x: spot.x,
                y: spot.y,
                width: size.width,
                height: size.height,
                status: "generating",
                thumb: pickThumbPreset(`${options.prompt}-${options.modelId}-${index}-${created.length}`),
                prompt: options.prompt,
                model: options.modelId,
                ratioId: options.ratioId,
                duration: options.kind === "video" ? options.duration ?? 8 : undefined,
                tag: options.kind === "video" ? "Video" : "Image",
                generated: true,
            });
        }
        const newEdges: StudioEdge[] = [];
        const linkSources = sources.slice(0, 4);
        if (linkSources.length) {
            const targets = created.length === 1 ? created : [created[0]];
            for (const source of linkSources) {
                for (const target of targets) {
                    newEdges.push({ id: createStudioId("edge"), source: source.id, target: target.id, role: "reference" });
                }
            }
        }
        updateStudioProject(projectId, { nodes: [...latest.nodes, ...created], edges: [...latest.edges, ...newEdges] });
        setSelectedEdgeId(null);
        selectNodes(created.map((node) => node.id));
        showToast(`原型演示：正在模拟生成 ${count} ${options.kind === "video" ? "段视频" : "张图片"}，不会调用真实付费模型`);
        const ids = created.map((node) => node.id);
        schedule(() => finishGenerating(ids), 1500 + count * 240);
    }, [checkpoint, currentProject, finishGenerating, getViewportCenterFlow, projectId, schedule, selectNodes, showToast]);

    const handleUploadFiles = useCallback(async (files: FileList | File[]) => {
        const picked = Array.from(files).slice(0, 6);
        if (!picked.length) return;
        checkpoint();
        const latest = currentProject();
        const center = getViewportCenterFlow();
        const additions: StudioNode[] = [];
        const occupied: RectSpot[] = latest.nodes.map((item) => ({ x: item.x, y: item.y, width: item.width, height: item.height }));
        for (const file of picked) {
            const name = file.name.slice(0, 80);
            const baseName = name.replace(/\.[a-z0-9]+$/i, "").slice(0, 24) || "上传素材";
            if (isImageFile(file)) {
                let dataUrl: string | undefined;
                if (file.size <= MAX_INLINE_UPLOAD_BYTES) {
                    dataUrl = await readFileAsDataUrl(file).catch(() => undefined);
                }
                const spot = findFreeSpotNear(center, { width: 280, height: 300 }, occupied);
                occupied.push({ x: spot.x, y: spot.y, width: 280, height: 300 });
                additions.push({
                    id: createStudioId("image"),
                    kind: "image",
                    title: baseName,
                    x: spot.x,
                    y: spot.y,
                    width: 280,
                    height: 300,
                    status: dataUrl ? "done" : "idle",
                    thumb: pickThumbPreset(name),
                    mediaUrl: dataUrl,
                    mediaName: name,
                    tag: "Upload",
                    prompt: `参考上传素材「${name}」`,
                    model: IMAGE_MODELS[0].id,
                    ratioId: "3:4",
                });
            } else if (isVideoFile(file)) {
                const spot = findFreeSpotNear(center, { width: 340, height: 220 }, occupied);
                occupied.push({ x: spot.x, y: spot.y, width: 340, height: 220 });
                additions.push({
                    id: createStudioId("video"),
                    kind: "video",
                    title: baseName,
                    x: spot.x,
                    y: spot.y,
                    width: 340,
                    height: 220,
                    status: "idle",
                    thumb: "mono",
                    mediaName: name,
                    tag: "Upload",
                    prompt: `参考上传视频「${name}」`,
                    model: VIDEO_MODELS[0].id,
                    ratioId: "16:9",
                    duration: 8,
                });
            }
        }
        if (!additions.length) {
            historyRef.current.past = historyRef.current.past.slice(0, -1);
            setHistoryTick((tick) => tick + 1);
            showToast("仅支持上传图片或视频文件");
            return;
        }
        updateStudioProject(projectId, { nodes: [...latest.nodes, ...additions] });
        setSelectedEdgeId(null);
        selectNodes(additions.map((node) => node.id));
        const last = additions[additions.length - 1];
        if (last) void flow.setCenter(last.x + last.width / 2, last.y + last.height / 2, { zoom, duration: 300 });
        showToast(`已添加 ${additions.length} 个上传节点（仅保存在本机浏览器）`);
    }, [checkpoint, currentProject, flow, getViewportCenterFlow, projectId, selectNodes, showToast, zoom]);

    const handleInsertAsset = useCallback((asset: LibraryAsset) => {
        checkpoint();
        const latest = currentProject();
        const center = getViewportCenterFlow();
        const isVideo = asset.kind === "video";
        const size = isVideo ? { width: 340, height: 220 } : { width: 280, height: 280 };
        const occupied = latest.nodes.map((item) => ({ x: item.x, y: item.y, width: item.width, height: item.height }));
        const spot = findFreeSpotNear(center, size, occupied);
        const node: StudioNode = {
            id: createStudioId(asset.kind),
            kind: asset.kind,
            title: asset.title,
            x: spot.x,
            y: spot.y,
            width: size.width,
            height: size.height,
            status: "done",
            thumb: asset.thumb,
            prompt: asset.prompt,
            tag: "Library",
            model: isVideo ? VIDEO_MODELS[0].id : IMAGE_MODELS[0].id,
            ratioId: isVideo ? "16:9" : "1:1",
            duration: isVideo ? 5 : undefined,
        };
        updateStudioProject(projectId, { nodes: [...latest.nodes, node] });
        setSelectedEdgeId(null);
        selectNodes([node.id]);
        void flow.setCenter(node.x + node.width / 2, node.y + node.height / 2, { zoom, duration: 300 });
        showToast(`已插入素材「${asset.title}」`);
    }, [checkpoint, currentProject, flow, getViewportCenterFlow, projectId, selectNodes, showToast, zoom]);

    const handleFocusNode = useCallback((id: string) => {
        const node = currentProject().nodes.find((item) => item.id === id);
        if (!node) return;
        setSelectedEdgeId(null);
        selectNodes([id]);
        void flow.setCenter(node.x + node.width / 2, node.y + node.height / 2, {
            zoom: Math.max(zoom, 0.85),
            duration: 420,
        });
        if (typeof window !== "undefined" && window.matchMedia("(max-width: 900px)").matches) setDrawer(null);
    }, [currentProject, flow, selectNodes, zoom]);

    const applyTemplate = useCallback((templateId: StudioTemplateId) => {
        checkpoint();
        const graph = buildTemplateGraph(templateId);
        updateStudioProject(projectId, { nodes: graph.nodes, edges: graph.edges });
        setSelectedEdgeId(null);
        selectNodes(graph.selectedIds);
        setQuickMenu(null);
        schedule(() => { fitView(); }, 120);
        showToast(`已载入模板「${STUDIO_TEMPLATES.find((item) => item.id === templateId)?.name ?? ""}」`);
    }, [checkpoint, fitView, projectId, schedule, selectNodes, showToast]);

    const openQuickMenuAt = useCallback((clientX: number, clientY: number) => {
        const rect = wrapperRef.current?.getBoundingClientRect();
        if (!rect) return;
        const screenX = Math.min(Math.max(clientX - rect.left, 12), Math.max(12, rect.width - 228));
        const screenY = Math.min(Math.max(clientY - rect.top, 64), Math.max(64, rect.height - 300));
        const flowPos = flow.screenToFlowPosition({ x: clientX, y: clientY });
        setQuickMenu({ screenX, screenY, flowX: flowPos.x, flowY: flowPos.y });
    }, [flow]);

    const handleWrapperDoubleClick = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
        const target = event.target as HTMLElement | null;
        if (!target) return;
        if (target.closest(".react-flow__node, .cs-promptbar, .cs-prompt-hint, .cs-rail, .cs-topbar, .cs-drawer, .cs-dock, .cs-zoom-cluster, .react-flow__minimap, .cs-quickmenu, .cs-empty-guide, .cs-modal-layer, .cs-agent-pill, button, input, textarea")) return;
        openQuickMenuAt(event.clientX, event.clientY);
    }, [openQuickMenuAt]);

    const persistPatch = useCallback((patch: Partial<StudioProject>) => {
        updateStudioProject(projectId, patch);
    }, [projectId]);

    const handleShare = useCallback(async () => {
        try {
            await navigator.clipboard.writeText(window.location.href);
            showToast("已复制画布链接（原型运行在本机，仅当前浏览器可访问）");
        } catch {
            showToast("无法访问剪贴板，请手动复制当前地址栏链接");
        }
    }, [showToast]);

    const handleExport = useCallback(() => {
        const json = exportStudioProject(projectId);
        if (!json) return;
        const blob = new Blob([json], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = `${sanitizeFileName(currentProject().title)}.canvas.json`;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        showToast("已导出 .canvas.json 备份");
    }, [currentProject, projectId, showToast]);

    const handleDuplicateProject = useCallback(() => {
        const copyId = duplicateStudioProject(projectId);
        if (!copyId) {
            showToast("复制项目失败");
            return;
        }
        showToast("已创建副本并打开");
        router.push(`/canvas/${copyId}`);
    }, [projectId, router, showToast]);

    const handleNewProject = useCallback(() => {
        const id = createStudioProject({ template: "blank" });
        router.push(`/canvas/${id}`);
    }, [router]);

    const commitRename = useCallback(() => {
        if (!renameState) return;
        const value = renameState.value.trim();
        if (!value) return;
        if (renameState.type === "project") {
            renameStudioProject(projectId, value);
            showToast("已重命名项目");
        } else if (renameState.nodeId) {
            checkpoint();
            const latest = currentProject();
            updateStudioProject(projectId, {
                nodes: latest.nodes.map((node) => (node.id === renameState.nodeId ? { ...node, title: value.slice(0, 120) } : node)),
            });
            showToast("已重命名卡片");
        }
        setRenameState(null);
    }, [checkpoint, currentProject, projectId, renameState, showToast]);

    const confirmDeleteProject = useCallback(() => {
        deleteStudioProject(projectId);
        setDeleteProjectOpen(false);
        router.push("/canvas");
    }, [projectId, router]);

    const sendAgentMessage = useCallback((text: string) => {
        const clean = text.trim();
        if (!clean) return;
        const latest = currentProject();
        const userMessage: StudioChatMessage = { id: createStudioId("msg"), role: "user", text: clean, createdAt: new Date().toISOString() };
        updateStudioProject(projectId, { chat: [...latest.chat, userMessage] });
        setAgentPending(true);
        schedule(() => {
            const now = currentProject();
            const reply = buildAgentReply(clean, now);
            const assistantMessage: StudioChatMessage = { id: createStudioId("msg"), role: "assistant", text: reply, createdAt: new Date().toISOString() };
            updateStudioProject(projectId, { chat: [...now.chat, assistantMessage] });
            if (mountedRef.current) setAgentPending(false);
        }, 900);
    }, [currentProject, projectId, schedule]);

    const resetAgentChat = useCallback(() => {
        updateStudioProject(projectId, { chat: initialChatMessage() });
        setAgentPending(false);
    }, [projectId]);

    const flowNodes = useMemo<StudioFlowNode[]>(() => project.nodes.map((node) => ({
        id: node.id,
        type: "studio" as const,
        position: { x: node.x, y: node.y },
        width: node.width,
        height: node.height,
        data: {
            node,
            onTextChange: handleTextChange,
            onRequestRename: requestRenameNode,
            onDuplicate: duplicateNode,
            onDelete: (id: string) => deleteNodes([id]),
        },
        selected: selectedIds.includes(node.id),
        dragHandle: ".cs-card, .cs-node-title",
    })), [project.nodes, selectedIds, handleTextChange, requestRenameNode, duplicateNode, deleteNodes]);

    const flowEdges = useMemo<StudioFlowEdge[]>(() => {
        if (!project.showEdges) return [];
        const nodeIds = new Set(project.nodes.map((node) => node.id));
        return project.edges
            .filter((edge) => nodeIds.has(edge.source) && nodeIds.has(edge.target))
            .map((edge) => ({
                id: edge.id,
                source: edge.source,
                target: edge.target,
                type: "studio-edge" as const,
                selected: edge.id === selectedEdgeId,
                data: { onDelete: deleteEdge, role: edge.role },
            }));
    }, [project.edges, project.showEdges, project.nodes, selectedEdgeId, deleteEdge]);

    const selectedNodes = useMemo(
        () => selectedIds.map((id) => project.nodes.find((node) => node.id === id)).filter((node): node is StudioNode => Boolean(node)),
        [selectedIds, project.nodes],
    );
    const busy = project.nodes.some((node) => node.status === "generating");

    const tasks = useMemo<TopBarTask[]>(() => {
        const running: TopBarTask[] = [];
        const done: TopBarTask[] = [];
        for (const node of project.nodes) {
            if (node.status === "generating") {
                running.push({
                    id: node.id,
                    title: node.title,
                    detail: `模拟生成中 · ${node.model ? findModelName(node.kind === "video" ? "video" : "image", node.model) : "原型模型"}`,
                    status: "running",
                });
            } else if (node.generated && node.status === "done") {
                done.push({
                    id: node.id,
                    title: node.title,
                    detail: `已完成 · ${node.model ? findModelName(node.kind === "video" ? "video" : "image", node.model) : "原型模型"}`,
                    status: "done",
                });
            }
        }
        return [...running, ...done.reverse()];
    }, [project.nodes]);

    const recentProjects = useMemo(
        () => [...store.projects]
            .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
            .slice(0, 8)
            .map((item) => ({ id: item.id, title: item.title, nodeCount: item.nodes.length })),
        [store.projects],
    );

    const minimapColors = useMemo(() => {
        const map = new Map<string, string>();
        for (const node of project.nodes) map.set(node.id, MINIMAP_COLORS[node.kind]);
        return map;
    }, [project.nodes]);

    const keyHandlerRef = useRef<(event: KeyboardEvent) => void>(() => undefined);
    keyHandlerRef.current = (event: KeyboardEvent) => {
        const target = event.target as HTMLElement | null;
        const inField = Boolean(target?.closest("input, textarea, select, [contenteditable='true']"));
        if (event.key === "Escape") {
            if (renameState || deleteProjectOpen || shortcutsOpen) return;
            if (quickMenuRef.current) {
                setQuickMenu(null);
                return;
            }
            if (target?.closest(".cs-drawer")) {
                setDrawer(null);
                return;
            }
            if (inField) {
                target?.blur();
                return;
            }
            selectNodes([]);
            setSelectedEdgeId(null);
            return;
        }
        if (inField || target?.closest(".cs-modal-layer, .cs-drawer")) return;
        const mod = event.metaKey || event.ctrlKey;
        if (mod && event.key.toLowerCase() === "z") {
            event.preventDefault();
            if (event.shiftKey) redo();
            else undo();
            return;
        }
        if (mod && event.key.toLowerCase() === "y") {
            event.preventDefault();
            redo();
            return;
        }
        if (mod && (event.key === "/" || event.code === "Slash")) {
            event.preventDefault();
            setDrawer((previous) => (previous === "agent" ? null : "agent"));
            return;
        }
        if (mod || event.altKey) return;
        const key = event.key.toLowerCase();
        if (key === "v") setTool("select");
        else if (key === "h") setTool("pan");
        else if (key === "t") addNodeAt("text");
        else if (key === "i") addNodeAt("image");
        else if (key === "m") addNodeAt("video");
        else if (key === "f") fitView();
        else if (key === "?" || (event.shiftKey && key === "/")) setShortcutsOpen(true);
        else if (key === "delete" || key === "backspace") {
            if (selectedEdgeRef.current) {
                event.preventDefault();
                deleteEdge(selectedEdgeRef.current);
            } else if (selectedIdsRef.current.length) {
                event.preventDefault();
                deleteNodes(selectedIdsRef.current);
            }
        }
    };

    useEffect(() => {
        const listener = (event: KeyboardEvent) => keyHandlerRef.current(event);
        window.addEventListener("keydown", listener);
        return () => window.removeEventListener("keydown", listener);
    }, []);

    const currentBackgroundNext = BACK_GROUPS.find((item) => item.id === project.backgroundMode)?.next ?? "dots";

    return (
        <FullscreenStage className="cs-root canvas-studio cs-workspace" ariaLabel={`Canvas 工作区：${project.title}`}>
            <div
                className="cs-workspace-inner"
                data-tool={tool}
                data-drawer={drawer ?? "none"}
                data-has-selection={selectedIds.length ? "true" : "false"}
                data-busy={busy ? "true" : "false"}
            >
            <input
                ref={fileInputRef}
                type="file"
                accept="image/*,video/*"
                multiple
                className="cs-hidden-input"
                aria-label="上传图片或视频"
                onChange={(event) => {
                    if (event.target.files?.length) void handleUploadFiles(event.target.files);
                    event.target.value = "";
                }}
            />

            <div ref={wrapperRef} className="cs-flow-wrap" onDoubleClick={handleWrapperDoubleClick}>
                <ReactFlow<StudioFlowNode, StudioFlowEdge>
                    nodes={flowNodes}
                    edges={flowEdges}
                    nodeTypes={studioNodeTypes}
                    edgeTypes={studioEdgeTypes}
                    onNodesChange={handleNodesChange}
                    onNodeDragStart={onNodeDragStart}
                    onNodeDragStop={onNodeDragStop}
                    onConnect={handleConnect}
                    onEdgeClick={(_event, edge) => {
                        setSelectedEdgeId(edge.id);
                        selectNodes([]);
                        setQuickMenu(null);
                    }}
                    onPaneClick={() => {
                        setQuickMenu(null);
                        setSelectedEdgeId(null);
                        selectNodes([]);
                    }}
                    onPaneContextMenu={(event) => {
                        event.preventDefault();
                        openQuickMenuAt(event.clientX, event.clientY);
                    }}
                    fitView
                    fitViewOptions={{ padding: FIT_VIEW_PADDING, maxZoom: 1 }}
                    minZoom={0.08}
                    maxZoom={2.5}
                    panOnDrag={tool === "pan" ? true : [1, 2]}
                    selectionOnDrag={tool === "select"}
                    selectionMode={SelectionMode.Partial}
                    zoomOnScroll
                    zoomOnPinch
                    zoomOnDoubleClick={false}
                    deleteKeyCode={null}
                    nodesDraggable={tool === "select"}
                    elementsSelectable={tool === "select"}
                    connectionRadius={140}
                    connectionLineStyle={{ stroke: "#38bdf8", strokeWidth: 1.9 }}
                >
                    {project.backgroundMode === "dots" ? (
                        <Background variant={BackgroundVariant.Dots} gap={22} size={1.5} color="rgba(255,255,255,0.145)" />
                    ) : null}
                    {project.backgroundMode === "lines" ? (
                        <Background variant={BackgroundVariant.Lines} gap={28} size={1} color="rgba(255,255,255,0.06)" />
                    ) : null}
                    {project.minimapOpen && project.nodes.length > 0 ? (
                        <MiniMap
                            position="bottom-left"
                            pannable
                            zoomable
                            ariaLabel="画布小地图"
                            bgColor="#151515"
                            maskColor="rgba(6, 8, 10, 0.74)"
                            nodeColor={(node: Node) => minimapColors.get(node.id) ?? "#8a8a8a"}
                            nodeStrokeWidth={0}
                            nodeBorderRadius={4}
                            className="cs-minimap"
                        />
                    ) : null}
                </ReactFlow>

                {project.nodes.length === 0 ? (
                    <div className="cs-empty-guide">
                        <div className="cs-empty-guide-card">
                            <p className="cs-kicker">EMPTY CANVAS</p>
                            <h2>从一张空白画布开始</h2>
                            <p>双击画布任意位置添加卡片，或用左侧工具条添加文本、图片与视频；也可以从下面的模板快速铺开一张分镜。</p>
                            <div className="cs-empty-guide-tpl">
                                {STUDIO_TEMPLATES.map((template) => (
                                    <button key={template.id} type="button" className="cs-empty-tpl" onClick={() => applyTemplate(template.id)}>
                                        <span className="cs-empty-tpl-badge">{template.badge}</span>
                                        <strong>{template.name}</strong>
                                        <small>{template.description}</small>
                                    </button>
                                ))}
                            </div>
                            <div className="cs-empty-guide-actions">
                                <button type="button" className="cs-btn cs-btn-primary" onClick={() => addNodeAt("text")}>
                                    <Plus size={15} strokeWidth={2} aria-hidden="true" />
                                    <span>添加第一张文本卡片</span>
                                </button>
                                <span className="cs-empty-guide-kbd">
                                    <kbd>T</kbd> 文本 <kbd>I</kbd> 图片 <kbd>M</kbd> 视频
                                </span>
                            </div>
                        </div>
                    </div>
                ) : null}

                {quickMenu ? (
                    <div className="cs-menu cs-quickmenu nodrag nopan" role="menu" aria-label="在此处添加卡片" style={{ left: quickMenu.screenX, top: quickMenu.screenY }}>
                        <div className="cs-menu-label">在此处添加</div>
                        <button type="button" role="menuitem" className="cs-menu-item cs-quickmenu-item" onClick={() => addNodeAt("text", { x: quickMenu.flowX, y: quickMenu.flowY })}>
                            <Type size={15} strokeWidth={1.7} aria-hidden="true" />
                            <span className="cs-quickmenu-copy">
                                <strong>文本卡片</strong>
                                <small>便签 / 脚本 / 提示词</small>
                            </span>
                        </button>
                        <button type="button" role="menuitem" className="cs-menu-item cs-quickmenu-item" onClick={() => addNodeAt("image", { x: quickMenu.flowX, y: quickMenu.flowY })}>
                            <ImageIcon size={15} strokeWidth={1.7} aria-hidden="true" />
                            <span className="cs-quickmenu-copy">
                                <strong>图片卡片</strong>
                                <small>占位缩略图，可用提示词条生成</small>
                            </span>
                        </button>
                        <button type="button" role="menuitem" className="cs-menu-item cs-quickmenu-item" onClick={() => addNodeAt("video", { x: quickMenu.flowX, y: quickMenu.flowY })}>
                            <Video size={15} strokeWidth={1.7} aria-hidden="true" />
                            <span className="cs-quickmenu-copy">
                                <strong>视频卡片</strong>
                                <small>占位视频，可模拟生成镜头</small>
                            </span>
                        </button>
                        <div className="cs-menu-sep" />
                        <button type="button" role="menuitem" className="cs-menu-item" onClick={() => { setQuickMenu(null); fileInputRef.current?.click(); }}>
                            <Upload size={14} strokeWidth={1.7} aria-hidden="true" />
                            <span>上传本地图片 / 视频</span>
                        </button>
                        <div className="cs-quickmenu-foot">Esc 关闭 · 右键画布也可打开</div>
                    </div>
                ) : null}

                <PromptBar
                    selectedNodes={selectedNodes}
                    busy={busy}
                    onGenerate={handleGenerate}
                    onClearSelection={() => {
                        selectNodes([]);
                        setSelectedEdgeId(null);
                    }}
                />
            </div>

            <TopBar
                project={project}
                recentProjects={recentProjects}
                tasks={tasks}
                drawer={drawer}
                libraryTab={libraryTab}
                settings={{ backgroundMode: project.backgroundMode, showEdges: project.showEdges, minimapOpen: project.minimapOpen }}
                onBack={() => router.push("/canvas")}
                onOpenProject={(id) => router.push(`/canvas/${id}`)}
                onNewProject={handleNewProject}
                onRenameProject={() => setRenameState({ type: "project", value: project.title })}
                onDuplicateProject={handleDuplicateProject}
                onExportProject={handleExport}
                onDeleteProject={() => setDeleteProjectOpen(true)}
                onShare={() => void handleShare()}
                onToggleAgent={() => setDrawer((previous) => (previous === "agent" ? null : "agent"))}
                onToggleLibrary={() => setDrawer((previous) => (previous === "library" ? null : "library"))}
                onBackgroundMode={(mode) => persistPatch({ backgroundMode: mode })}
                onToggleEdges={() => persistPatch({ showEdges: !currentProject().showEdges })}
                onToggleMinimap={() => persistPatch({ minimapOpen: !currentProject().minimapOpen })}
                onOpenShortcuts={() => setShortcutsOpen(true)}
            />

            <ToolRail
                tool={tool}
                collapsed={railCollapsed}
                canUndo={canUndo}
                canRedo={canRedo}
                canDelete={selectedIds.length > 0 || Boolean(selectedEdgeId)}
                onSelectTool={selectTool}
                onAdd={(kind) => addNodeAt(kind)}
                onUpload={() => fileInputRef.current?.click()}
                onUndo={undo}
                onRedo={redo}
                onDelete={() => {
                    if (selectedEdgeRef.current) deleteEdge(selectedEdgeRef.current);
                    else if (selectedIdsRef.current.length) deleteNodes(selectedIdsRef.current);
                }}
                onToggleCollapse={() => setRailCollapsed((value) => !value)}
            />

            <BottomDock
                backgroundMode={project.backgroundMode}
                showEdges={project.showEdges}
                minimapOpen={project.minimapOpen}
                onCycleBackground={() => persistPatch({ backgroundMode: currentBackgroundNext })}
                onToggleEdges={() => persistPatch({ showEdges: !currentProject().showEdges })}
                onToggleMinimap={() => persistPatch({ minimapOpen: !currentProject().minimapOpen })}
                onOpenShortcuts={() => setShortcutsOpen(true)}
            />

            <ZoomCluster
                zoom={zoom}
                onZoomIn={() => void flow.zoomIn({ duration: 180 })}
                onZoomOut={() => void flow.zoomOut({ duration: 180 })}
                onResetZoom={() => void flow.zoomTo(1, { duration: 180 })}
                onFitView={fitView}
            />

            <AgentPill visible={drawer !== "agent"} onOpen={() => setDrawer("agent")} />

            <LibraryDrawer
                open={drawer === "library"}
                tab={libraryTab}
                onTabChange={setLibraryTab}
                onClose={() => setDrawer(null)}
                nodes={project.nodes}
                onInsert={handleInsertAsset}
                onFocusNode={handleFocusNode}
            />

            <AgentDrawer
                open={drawer === "agent"}
                messages={project.chat}
                pending={agentPending}
                projectTitle={project.title}
                selectedCount={selectedIds.length}
                nodeCount={project.nodes.length}
                modelId={agentModelId}
                onModelChange={setAgentModelId}
                onSend={sendAgentMessage}
                onNewChat={resetAgentChat}
                onClose={() => setDrawer(null)}
            />

            <StudioModal
                open={Boolean(renameState)}
                title={renameState?.type === "project" ? "重命名项目" : "重命名卡片"}
                description={renameState?.type === "project" ? "修改后会立即同步到画布库与最近项目列表。" : "卡片标题会显示在卡片左上角与资产库中。"}
                onClose={() => setRenameState(null)}
                footer={
                    <>
                        <button type="button" className="cs-btn cs-btn-ghost" onClick={() => setRenameState(null)}>
                            取消
                        </button>
                        <button type="button" className="cs-btn cs-btn-primary" disabled={!renameState?.value.trim()} onClick={commitRename}>
                            保存
                        </button>
                    </>
                }
            >
                <label className="cs-field">
                    <span>{renameState?.type === "project" ? "项目名称" : "卡片标题"}</span>
                    <input
                        className="cs-input"
                        autoFocus
                        maxLength={80}
                        value={renameState?.value ?? ""}
                        placeholder={renameState?.type === "project" ? "输入项目名称" : "输入卡片标题"}
                        onChange={(event) => setRenameState((previous) => (previous ? { ...previous, value: event.target.value } : previous))}
                        onKeyDown={(event) => {
                            event.stopPropagation();
                            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                                event.preventDefault();
                                commitRename();
                            }
                        }}
                    />
                </label>
            </StudioModal>

            <StudioModal
                open={deleteProjectOpen}
                title="删除这张画布？"
                description={`「${project.title}」及其 ${project.nodes.length} 张卡片、${project.edges.length} 条连线将从画布库移除，此操作不可撤销。`}
                onClose={() => setDeleteProjectOpen(false)}
                footer={
                    <>
                        <button type="button" className="cs-btn cs-btn-ghost" onClick={() => setDeleteProjectOpen(false)}>
                            取消
                        </button>
                        <button type="button" className="cs-btn cs-btn-danger" onClick={confirmDeleteProject}>
                            <Trash2 size={14} strokeWidth={1.8} aria-hidden="true" />
                            <span>确认删除</span>
                        </button>
                    </>
                }
            />

            <StudioModal
                open={shortcutsOpen}
                title="键盘快捷键"
                description="原型快捷键在画布可交互区域内生效；输入框聚焦时不会触发。"
                onClose={() => setShortcutsOpen(false)}
                width={460}
                footer={
                    <button type="button" className="cs-btn cs-btn-primary" onClick={() => setShortcutsOpen(false)}>
                        知道了
                    </button>
                }
            >
                <div className="cs-shortcut-grid">
                    {[
                        ["V", "选择工具"],
                        ["H", "抓手工具（拖动平移）"],
                        ["T", "添加文本卡片"],
                        ["I", "添加图片占位卡片"],
                        ["M", "添加视频占位卡片"],
                        ["F", "适应画布"],
                        ["⌘ / Ctrl + Z", "撤销"],
                        ["⇧⌘ / Ctrl + Shift + Z", "重做"],
                        ["Delete / Backspace", "删除所选卡片或连线"],
                        ["⌘ / Ctrl + /", "打开或关闭 Agent 抽屉"],
                        ["双击画布", "打开添加卡片快捷菜单"],
                        ["?", "打开快捷键说明"],
                    ].map(([keys, label]) => (
                        <div key={keys} className="cs-shortcut-row">
                            <span>{label}</span>
                            <kbd>{keys}</kbd>
                        </div>
                    ))}
                </div>
            </StudioModal>

            {toast ? (
                <div className="cs-toast cs-toast-workspace" role="status">
                    {toast}
                </div>
            ) : null}
            </div>
        </FullscreenStage>
    );
}
