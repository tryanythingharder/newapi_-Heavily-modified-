"use client";

// Videvo Canvas Studio workspace adapted for New API, 2026-12-14.
// Original geometry and guide rendering retain their AGPLv3 notices in this directory.
import "@xyflow/react/style.css";
import { ReactFlow, ReactFlowProvider, Background, BackgroundVariant, Handle, Position, SelectionMode, useReactFlow, type Node, type NodeProps, type NodeChangeset } from "@xyflow/react";
import { App, Tooltip } from "antd";
import { ArrowLeft, Copy, Expand, Hand, ImageIcon, Minus, MousePointer2, Plus, Redo2, Settings2, Trash2, Type, Undo2, Upload, Video, X } from "lucide-react";
import { nanoid } from "nanoid";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { useThemeStore } from "@/stores/use-theme-store";
import { requireAccountSession, assertAccountSession } from "@/lib/account-scoped-storage";
import { resolveImageUrl, uploadImage } from "@/services/image-storage";
import { resolveMediaUrl, setMediaBlob } from "@/services/file-storage";
import { useCanvasStore, type CanvasProject } from "../stores/use-canvas-store";
import { CanvasNodeType as Kind, type CanvasNodeData as Card } from "../types";
import { Composer, Results } from "../../studio/composer";
import { createStudio, type MediaKind, type StudioItem } from "../../studio/store";
import { cardDimensionsForRatio, findNonOverlappingPosition } from "./lib/node-layout";
import { computeSnapGuides, snapThresholdForZoom, type SnapGuideLine } from "./lib/snap-guides";
import { SnapGuidesOverlay } from "./components/snap-guides-overlay";
import type { CanvasPersistedNode } from "./types";

type Graph = Pick<CanvasProject, "nodes" | "connections">;
type FlowCard = Node<{ card: Card; edit: (id: string, value: string) => void; open: (id: string) => void }, "card">;
const names = { text: "文本", image: "图片", video: "视频" };
function geometry(node: Card): CanvasPersistedNode {
    const kind = node.type === Kind.Text ? "text" : node.type === Kind.Video ? "video" : "image";
    return { id: node.id, position: node.position, width: node.width, height: node.height, type: kind, data: { kind, title: node.title } };
}
function mediaUrl(n: Card) {
    const resolve = n.type === Kind.Image ? resolveImageUrl : resolveMediaUrl;
    return resolve(n.metadata?.storageKey, n.metadata?.content || "");
}
const Media = memo(function Media({ node }: { node: Card }) {
    const [url, setUrl] = useState("");
    const key = node.metadata?.storageKey;
    const source = node.metadata?.content;
    useEffect(() => {
        let live = true;
        setUrl("");
        void mediaUrl(node).then((v) => { if (live) setUrl(v); }).catch(() => undefined);
        return () => { live = false; };
    }, [key, source, node.type]);
    if (!url) return <span className="text-sm opacity-60">原始文件不可用</span>;
    return node.type === Kind.Image ? <img src={url} draggable={false} alt={node.title} className="size-full object-contain" /> : <video className="nodrag size-full object-contain" controls src={url} preload="metadata" />;
});
const CardView = memo(function CardView({ data, selected }: NodeProps<FlowCard>) {
    const { card, edit, open } = data;
    const Icon = card.type === Kind.Image ? ImageIcon : Video;
    return <div className={"relative size-full rounded-2xl border border-foreground/10 bg-background text-foreground shadow-sm " + (selected ? "ring-2 ring-foreground/75 ring-offset-4 ring-offset-background" : "")}>
        <div className="absolute inset-x-0 -top-8 truncate text-sm font-medium">{card.title}</div>
        <Handle type="target" position={Position.Left} className="!size-4 !border-2 !border-background !bg-foreground/60" />
        <div className="grid size-full place-items-center overflow-hidden rounded-2xl">
            {card.type === Kind.Text ? <textarea aria-label="文本内容" className="nodrag nowheel size-full resize-none bg-transparent p-5 text-base outline-none" placeholder="写下描述，连到图片或视频…" value={card.metadata?.content || ""} onChange={(e) => edit(card.id, e.target.value)} /> :
                card.metadata?.content || card.metadata?.storageKey ? <Media node={card} /> :
                <button onClick={() => open(card.id)} className="nodrag flex flex-col items-center gap-3 rounded-xl px-6 py-5 text-sm hover:bg-muted"><Icon className="size-9" strokeWidth={1.4} />{card.type === Kind.Image ? "生成图片" : "生成视频"}</button>}
        </div>
        <Handle type="source" position={Position.Right} className="!size-4 !border-2 !border-background !bg-foreground/60" />
    </div>;
});
const nodeTypes = { card: CardView };
const control = "inline-flex size-9 shrink-0 items-center justify-center rounded-xl transition hover:bg-foreground/10 disabled:opacity-30 [&>svg]:size-[18px]";
const panel = "absolute z-10 flex items-center gap-1 rounded-2xl border border-foreground/10 bg-background/95 p-1.5 text-foreground shadow-sm backdrop-blur";

export default function Workspace({ project }: { project: CanvasProject }) {
    return <ReactFlowProvider><Editor project={project} /></ReactFlowProvider>;
}
function Editor({ project }: { project: CanvasProject }) {
    const { message } = App.useApp();
    const router = useRouter();
    const theme = useThemeStore(s => s.theme);
    const flow = useReactFlow<FlowCard>();
    const input = useRef<HTMLInputElement>(null);
    const [selected, select] = useState<string[]>([]);
    const [pan, setPan] = useState(false);
    const [guides, setGuides] = useState<SnapGuideLine[]>([]);
    const [zoom, setZoom] = useState(project.viewport.k);
    const [active, setActive] = useState<{ id: string; kind: MediaKind; store: ReturnType<typeof createStudio> }>();
    const live = useRef(true);
    useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
    const current = useCallback(() => useCanvasStore.getState().projects.find(p => p.id === project.id)!, [project.id]);
    const update = useCallback((patch: Partial<Graph>) => useCanvasStore.getState().updateProject(project.id, patch), [project.id]);
    const undo = useRef<Graph[]>([]);
    const redo = useRef<Graph[]>([]);
    const snapshot = useCallback(() => { const {nodes, connections} = current(); return { nodes, connections }; }, [current]);
    const checkpoint = useCallback(() => {
        undo.current = [...undo.current.slice(-39), snapshot()];
        redo.current = [];
    }, [snapshot]);
    const travel = useCallback((back: boolean) => {
        const next = (back ? undo : redo).current.pop();
        if (!next) return;
        (back ? redo : undo).current.push(snapshot());
        update(next); select([]); setActive(undefined);
    }, [snapshot, update]);
    const lastEdit = useRef({ id: "", at: 0 });
    const edit = useCallback((id: string, value: string) => {
        if (lastEdit.current.id !== id || Date.now() - lastEdit.current.at > 750) checkpoint();
        lastEdit.current = { id, at: Date.now() };
        update({ nodes: current().nodes.map(n => n.id === id ? { ...n, metadata: { ...n.metadata, content: value } } : n) });
    }, [current, checkpoint, update]);
    const open = useCallback(async (id: string) => {
        const session = requireAccountSession();
        const { nodes, connections } = current();
        const card = nodes.find(n => n.id === id);
        if (!card || card.type === Kind.Text) return;
        const refs = nodes.filter(n => connections.some(e => e.toNodeId === id && e.fromNodeId === n.id));
        const kind = card.type === Kind.Video ? "video" : "image";
        const prompt = [...refs.filter(n => n.type === Kind.Text).map(n => n.metadata?.content), card.metadata?.prompt].filter(Boolean).join("\n");
        const source = refs.find(n => n.type === Kind.Image);
        try {
            const url = source && await mediaUrl(source);
            assertAccountSession(session);
            if (!live.current) return;
            if (source && !url) { message.warning("请先为上游图片节点添加图片"); return; }
            const image = url ? { url, storageKey: source?.metadata?.storageKey } : undefined;
            select([id]); setActive({ id, kind, store: createStudio({ kind, value: { prompt, image } }) });
        } catch { if (live.current) message.error("无法读取参考图"); }
    }, [current, message]);
    const remove = useCallback(() => {
        if (!selected.length) return;
        checkpoint(); const { nodes, connections } = current();
        update({ nodes: nodes.filter(n => !selected.includes(n.id)), connections: connections.filter(e => !selected.includes(e.fromNodeId) && !selected.includes(e.toNodeId)) });
        select([]); setActive(undefined);
    }, [current, checkpoint, update, selected]);
    useEffect(() => {
        function key(e: KeyboardEvent) {
            if ((e.target as HTMLElement)?.closest("input,textarea,[contenteditable=true],.ant-modal") || active) return;
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); travel(!e.shiftKey); }
            if (e.key === "Backspace" || e.key === "Delete") { e.preventDefault(); remove(); }
        }
        window.addEventListener("keydown", key);
        return () => window.removeEventListener("keydown", key);
    }, [travel, remove, active]);
    const add = (type: Kind.Image | Kind.Video | Kind.Text, metadata?: Card["metadata"], title?: string) => {
        const from = current().nodes.find(n => selected.length === 1 && selected[0] === n.id);
        const size = type === Kind.Text ? { width: 320, height: 220 } : cardDimensionsForRatio(type, undefined, metadata?.naturalWidth, metadata?.naturalHeight);
        const center = flow.screenToFlowPosition({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
        const preferred = from ? { x: from.position.x + from.width + 100, y: from.position.y } : { x: center.x-size.width/2, y: center.y-size.height/2 };
        const position = findNonOverlappingPosition(preferred, size, current().nodes.map(geometry));
        const node = { id: nanoid(), title: title || names[type], type, position, ...size, metadata };
        const connect = from && from.type !== Kind.Video && type !== Kind.Text && !metadata;
        checkpoint(); update({ nodes: [...current().nodes, node], connections: connect ? [...current().connections, { id: nanoid(), fromNodeId: from.id, toNodeId: node.id }] : current().connections });
        select([node.id]); setPan(false); setActive(undefined);
        void flow.setCenter(position.x + size.width/2, position.y + size.height/2, { zoom: Math.min(1, flow.getZoom()), duration: 220 });
    };
    async function upload(files: File[]) {
        const session = requireAccountSession();
        for (const file of files) {
            try {
                if (!live.current) return;
                if (file.type.startsWith("image/")) {
                    const image = await uploadImage(file, { localOnly: true });
                    assertAccountSession(session);
                    if (live.current) add(Kind.Image, { content: image.url, storageKey: image.storageKey, naturalWidth: image.width, naturalHeight: image.height }, file.name);
                } else if (file.type.startsWith("video/")) {
                    const storageKey = "video:" + nanoid();
                    const content = await setMediaBlob(storageKey, file);
                    assertAccountSession(session);
                    if (live.current) add(Kind.Video, { content, storageKey }, file.name);
                } else message.warning("请选择图片或视频");
            } catch { if (live.current) message.error("素材未能保存"); return; }
        }
    }
    const change = (changes: NodeChangeset<FlowCard>) => {
        const moving = new Map<string, {x: number; y: number}>();
        const ids = new Set(selected);
        let selectionDirty = false;
        for (const c of changes) {
            if (c.type === "position" && c.position) moving.set(c.id, c.position);
            if (c.type === "select") { selectionDirty = true; if (c.selected) ids.add(c.id); else ids.delete(c.id); }
        }
        if (selectionDirty) select([...ids]);
        if (!moving.size) return;
        const nodes = current().nodes;
        const snap = computeSnapGuides(nodes.filter(n => moving.has(n.id)).map(n => ({ ...n, position: moving.get(n.id)! })), nodes.map(geometry), snapThresholdForZoom(flow.getZoom()));
        setGuides(snap.guides);
        update({ nodes: nodes.map(n => { const p = moving.get(n.id); return p ? { ...n, position: { x: p.x + snap.dx, y: p.y + snap.dy } } : n; }) });
    };
    async function useResult(item: StudioItem) {
        if (!active) return;
        const session = requireAccountSession();
        try {
            const blob = await fetch(item.url).then(r => { if (!r.ok) throw new Error(); return r.blob(); });
            assertAccountSession(session);
            const storageKey = item.kind + ":" + nanoid();
            const media = item.kind === "image" ? await uploadImage(blob, { localOnly: true }) : { storageKey, url: await setMediaBlob(storageKey, blob) };
            assertAccountSession(session);
            if (!live.current) return;
            checkpoint(); update({ nodes: current().nodes.map(n => n.id !== active.id ? n : { ...n, ...cardDimensionsForRatio(item.kind, undefined, item.width, item.height), metadata: { ...n.metadata, content: media.url, storageKey: media.storageKey, model: item.model, prompt: item.prompt, status: "success" } }) });
            setActive(undefined);
        } catch { if (live.current) message.error("作品未能写入画布，请检查本地空间"); }
    }
    const selectedCard = project.nodes.find(n => selected.length === 1 && n.id === selected[0]);
    const btn = (label: string, Icon: typeof Plus, run: () => void, disabled = false, pressed = false) => <Tooltip title={label}><button type="button" aria-label={label} disabled={disabled} className={control + (pressed ? " bg-foreground/10" : "")} onClick={run}><Icon /></button></Tooltip>;
    const leave = async (url: string) => {
        const session = requireAccountSession();
        try { await useCanvasStore.getState().updateProject(project.id, {}, { immediate: true }); assertAccountSession(session); if (live.current) router.push(url); }
        catch { if (live.current) message.error("画布保存失败，请稍后重试"); }
    };
    return <main className="relative size-full overflow-hidden bg-muted/35" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); void upload(Array.from(e.dataTransfer.files)); }}>
        <ReactFlow<FlowCard> nodeTypes={nodeTypes} nodes={project.nodes.map(card => ({ id: card.id, type: "card", position: card.position, width: card.width, height: card.height, data: { card, edit, open }, selected: selected.includes(card.id) }))}
            edges={project.connections.map(e => ({ id: e.id, source: e.fromNodeId, target: e.toNodeId, style: { strokeWidth: 2 } }))}
            defaultViewport={{ x: project.viewport.x, y: project.viewport.y, zoom: project.viewport.k }} minZoom={0.08} maxZoom={6}
            panOnDrag={pan ? true : [1,2]} selectionOnDrag={!pan} selectionMode={SelectionMode.Partial} panOnScroll zoomOnPinch zoomOnDoubleClick={false} deleteKeyCode={null} onlyRenderVisibleElements proOptions={{ hideAttribution: true }}
            onNodesChange={change} onNodeDragStart={checkpoint} onSelectionDragStart={checkpoint} onNodeDragStop={() => setGuides([])} onSelectionDragStop={() => setGuides([])}
            onMoveEnd={(_,v) => { setZoom(v.zoom); if (live.current) useCanvasStore.getState().updateProject(project.id, { viewport: { x: v.x, y: v.y, k: v.zoom } }); }}
            onConnect={({ source, target }) => {
                const { nodes, connections } = current();
                const src = nodes.find(n => n.id === source), dst = nodes.find(n => n.id === target);
                if (!src || !dst || source === target || connections.some(e => e.fromNodeId === source && e.toNodeId === target)) return;
                if (src.type === Kind.Video || dst.type === Kind.Text || (src.type === Kind.Image && connections.some(e => e.toNodeId === target && nodes.some(n => n.id === e.fromNodeId && n.type === Kind.Image)))) { message.info("轻量模式支持多段文本和一张参考图连入图片或视频，请在完整编辑器中使用更多参考素材"); return; }
                checkpoint(); update({ connections: [...connections, { id: nanoid(), fromNodeId: source, toNodeId: target }] });
            }} onEdgeDoubleClick={(_, e) => { checkpoint(); update({ connections: current().connections.filter(c => c.id !== e.id) }); }}
            onPaneClick={() => select([])} onNodeDoubleClick={(_,n) => void open(n.id)} style={theme === "dark" ? { colorScheme: "dark" } : { colorScheme: "light" }}>
            <Background variant={BackgroundVariant.Dots} gap={22} size={1.3} />
            <SnapGuidesOverlay guides={guides} />
        </ReactFlow>
        <div className={panel + " left-3 top-3"}>{btn("返回画布首页", ArrowLeft, () => void leave("/studio"))}
            <input aria-label="画布名称" className="w-28 bg-transparent px-1 text-sm outline-none sm:w-44" defaultValue={project.title} onBlur={e => { const text = e.target.value.trim() || project.title; e.target.value = text; if (text !== project.title) useCanvasStore.getState().renameProject(project.id, text); }} onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }} />
        </div>
        <div className={panel + " right-3 top-3"}>{btn("撤销", Undo2, () => travel(true), !undo.current.length)}{btn("重做", Redo2, () => travel(false), !redo.current.length)}{btn("完整编辑器与助手", Settings2, () => void leave("/canvas/" + project.id + "?editor=full"))}</div>
        <div className={panel + " left-3 top-1/2 -translate-y-1/2 flex-col"}>
            {btn(pan ? "切换到选择" : "切换到平移", pan ? Hand : MousePointer2, () => setPan(!pan), false, true)}
            <hr className="my-1 w-6 border-foreground/10" />
            {btn("添加文本", Type, () => add(Kind.Text))}{btn("添加图片", ImageIcon, () => add(Kind.Image))}{btn("添加视频", Video, () => add(Kind.Video))}{btn("上传素材", Upload, () => input.current?.click())}
            <input ref={input} hidden multiple type="file" accept="image/*,video/*" onChange={e => { void upload(Array.from(e.target.files || [])); e.target.value = ""; }} />
        </div>
        {!project.nodes.length && <div className="pointer-events-none absolute inset-0 grid place-content-center pl-10 text-center"><h2 className="mb-5 text-xl font-semibold">从一个节点开始</h2><div className="pointer-events-auto flex gap-2 sm:gap-4">{([Kind.Text, Kind.Image, Kind.Video] as const).map((type,i) => { const Icon = [Type,ImageIcon,Video][i]; return <button key={type} onClick={() => add(type)} className="flex size-20 flex-col items-center justify-center gap-3 rounded-2xl border border-foreground/10 bg-background text-sm shadow-sm transition hover:-translate-y-1 sm:size-28"><Icon strokeWidth={1.5}/>{names[type]}</button>; })}</div><p className="mt-5 text-xs text-muted-foreground">也可以拖入图片或视频</p></div>}
        {!active && selected.length > 0 && <div className={panel + " bottom-16 left-1/2 -translate-x-1/2 sm:bottom-5"}>
            {selectedCard && selectedCard.type !== Kind.Text && <button className="rounded-xl bg-foreground px-4 py-2 text-sm text-background" onClick={() => void open(selectedCard.id)}>创作</button>}
            {selectedCard && btn("复制节点", Copy, () => add(selectedCard.type as Kind.Image | Kind.Video | Kind.Text, { ...selectedCard.metadata }, selectedCard.title))}
            {btn("删除节点", Trash2, remove)}
        </div>}
        <div className={panel + " bottom-3 left-3"}>{btn("缩小", Minus, () => void flow.zoomOut())}<button className="text-xs tabular-nums" onClick={() => void flow.zoomTo(1)}>{Math.round(zoom * 100)}%</button>{btn("放大", Plus, () => void flow.zoomIn())}{btn("适应画布", Expand, () => void flow.fitView({ padding: 0.25, maxZoom: 1.25 }))}</div>
        {active && <section className={panel + " bottom-3 left-1/2 max-h-[calc(100%-1.5rem)] w-[min(780px,94%)] -translate-x-1/2 flex-col !items-stretch overflow-auto !p-3"}>
            <div className="flex items-center justify-between px-2 text-sm"><span>{active.kind === "image" ? "图像创作" : "视频创作"} · 选择作品放入节点</span><Link href="/studio/works" className="ml-auto mr-3 text-xs">作品库</Link>{btn("关闭面板", X, () => setActive(undefined))}</div>
            <Composer kind={active.kind} store={active.store} />
            <Results kind={active.kind} store={active.store} onChoose={item => void useResult(item)} />
        </section>}
    </main>;
}
