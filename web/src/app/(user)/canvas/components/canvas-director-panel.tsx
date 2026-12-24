"use client";

import { Clapperboard, LoaderCircle, Play, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useThemeStore } from "@/stores/use-theme-store";
import { canvasThemes } from "@/lib/canvas-theme";
import { applyDraft, changedNodes, deletionImpact, dependencyInputs, editDraft, MAX_GENERATIONS, mediaKind, meta, storyboard, restoreVersion, type DirectorDraft, type Graph } from "../agent/director";
import { CanvasNodeType as Kind, type CanvasNodeData, type CanvasConnection, type Position } from "../types";
import { resolveImageUrl } from "@/services/image-storage";
import { resolveMediaUrl } from "@/services/file-storage";

type GenerateItem = { nodeId: string; mode: "image" | "video" | "audio" | "text"; prompt: string; forceOverwrite?: boolean; label?: string };

export function CanvasDirectorPanel(props: {
    draft: DirectorDraft | null;
    setDraft: React.Dispatch<React.SetStateAction<DirectorDraft | null>>;
    autoPrepare: boolean;
    getCenter: () => Position;
    onLocate: (node: CanvasNodeData) => void;
    nodes: CanvasNodeData[];
    connections: CanvasConnection[];
    selectedNodeIds: Set<string>;
    onFocusNode: (id: string) => void;
    onApply: (graph: Graph) => void;
    onGenerate: (items: GenerateItem[]) => Promise<boolean>;
    onDelete: (nodeIds: string[], edgeIds: string[]) => Promise<boolean>;
}) {
    const theme = canvasThemes[useThemeStore((state) => state.theme)];
    const [open, setOpen] = useState(true);
    const [prompt, setPrompt] = useState("");
    const [count, setCount] = useState(3);
    const [withVideo, setWithVideo] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const { draft, setDraft } = props;
    const [compareId, setCompareId] = useState("");
    const [lastIds, setLastIds] = useState<string[]>([]);
    const [refs, setRefs] = useState<string[]>([]);
    const [busy, setBusy] = useState(false);
    const base = useMemo<Graph>(() => ({ nodes: props.nodes, connections: props.connections }), [props.nodes, props.connections]);
    const readyRefs = props.nodes.filter(n => n.metadata?.content && (n.type === Kind.Text || mediaKind(n)) && !n.metadata?.batchRootId && !["loading", "stopping"].includes(n.metadata.status || ""));
    const focused = props.selectedNodeIds.size === 1 ? props.nodes.find(n => props.selectedNodeIds.has(n.id)) : undefined;
    const versions = focused ? meta(focused).directorVersions || [] : [];
    const previous = focused && meta(focused).directorPrevious;
    const available = previous && !versions.some(v => v.id === previous.id) ? [...versions, previous] : versions;
    const selected = available.find(v => v.id === compareId) || available.find(v => v.id !== (focused && meta(focused).directorCurrent)) || available.at(-1);
    const impact = draft ? deletionImpact(base, draft.deleteNodes, draft.deleteEdges) : null;
    const hasDeletes = Boolean(impact && (impact.nodes.length || impact.connections.length));
    useEffect(() => { if (draft) setOpen(true); }, [draft]);
    const nodeTitle = (id: string) => base.nodes.find((node) => node.id === id)?.title || (draft?.nodes.find((node) => node.id === id)?.title) || id;
    const nodeById = (id: string) => draft?.nodes.find((node) => node.id === id) || base.nodes.find((node) => node.id === id);
    const changed = draft ? changedNodes(draft) : [];
    const addedEdges = draft ? draft.connections.filter((edge) => !draft.base.connections.some((before) => before.id === edge.id)) : [];
    const target = draft?.targetId ? nodeById(draft.targetId) : undefined;

    function prepare() {
        if (!prompt.trim()) { setError("请输入想编排的故事、镜头数，或要修改的镜头。"); return; }
        setBusy(true); setError(""); setNotice("");
        try {
            const next = storyboard(base, prompt.trim(), count, refs, props.getCenter(), withVideo);
            setDraft(next);
            if (next.targetId) setNotice("已定位目标镜头，仅修改该节点，其他镜头和下游引用保持不动。确认落图后可单独生成这一项。");
            else setNotice("已生成分镜与连线草案，尚未写入画布。可逐项编辑标题、提示词和时长，确认后才落图。");
        } catch (cause) { setDraft(null); setError(cause instanceof Error ? cause.message : "无法生成导演草案"); }
        finally { setBusy(false); }
    }

    async function commit() {
        if (!draft || busy) return;
        setBusy(true); setError("");
        try {
            const graph = applyDraft(draft, { nodes: props.nodes, connections: props.connections });
            const mediaNodes = changedNodes(draft).filter(n => mediaKind(n) && (!n.metadata?.content || n.id === draft.targetId));
            props.onApply(graph);
            const ids = changedNodes(draft).map(n => n.id);
            setLastIds(ids);
            if (ids.length) props.onFocusNode(draft.targetId || mediaNodes[0]?.id || ids[0]);
            setDraft(hasDeletes ? { ...draft, nodes: graph.nodes, connections: graph.connections, base: graph } : null);
            setPrompt("");
            setNotice("已写入画布，可一次撤销。请选中镜头核对生成费用。");
            if (props.autoPrepare && mediaNodes.length) await props.onGenerate(mediaNodes.map(n => ({ nodeId: n.id, mode: mediaKind(n)!, prompt: n.metadata?.prompt || "", label: n.title, forceOverwrite: true })));
        } catch (cause) { setError(cause instanceof Error ? cause.message : "无法应用导演草案"); }
        finally { setBusy(false); }
    }

    async function generateSelected(ids = props.selectedNodeIds) {
        if (busy) return;
        setBusy(true); setError(""); setNotice("");
        try {
            const items: GenerateItem[] = [];
            for (const id of ids) {
                const node = props.nodes.find((value) => value.id === id);
                const mode = node && mediaKind(node);
                if (!node || !mode) continue;
                const text = node.metadata?.prompt || "";
                if (!text.trim()) { setError("节点「" + node.title + "」缺少提示词。"); continue; }
                try { dependencyInputs(base, node, mode, text); items.push({ nodeId: node.id, mode, prompt: text, label: node.title, forceOverwrite: true }); }
                catch (cause) { setError(cause instanceof Error ? cause.message : "上游尚未就绪"); }
            }
            if (!items.length) { if (!error) setNotice("请先在画布选择已有内容和提示词的媒体节点；需要上游结果时请先生成并选定版本。"); return; }
            const ok = await props.onGenerate(items);
            if (ok) setNotice("已确认生成，可在任务中心查看状态。");
        } catch (cause) { setError(cause instanceof Error ? cause.message : "无法准备生成"); }
        finally { setBusy(false); }
    }

    if (!open) return <button type="button" onClick={() => setOpen(true)} className="fixed right-4 top-20 z-30 inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs shadow" style={{ background: theme.node.panel, borderColor: theme.node.stroke, color: theme.node.text }} aria-label="打开画布导演"><Clapperboard className="size-3.5" />导演</button>;

    return <aside data-canvas-director className="flex w-[320px] shrink-0 flex-col border-l" style={{ background: theme.node.panel, borderColor: theme.node.stroke, color: theme.node.text }} aria-label="画布导演">
        <header className="flex items-center justify-between border-b px-4 py-3" style={{ borderColor: theme.node.stroke }}>
            <h2 className="flex items-center gap-2 text-sm font-medium"><Clapperboard className="size-4" />画布导演 <span className="text-[11px] opacity-55">草案 · 待确认</span></h2>
            <button type="button" className="rounded-md p-1 opacity-65 hover:opacity-100" aria-label="收起导演" onClick={() => setOpen(false)}><X className="size-4" /></button>
        </header>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 text-xs leading-5">
            <p className="opacity-65">导演只先编排分镜、修改提示词和连线，写入画布后可一次撤销。生成图片、视频或音频会另列模型与费用清单，由你在共享确认页批准；模型回复不能授权扣费。</p>
            <div className="grid gap-2 sm:grid-cols-[1fr_88px]">
                <label className="grid gap-1"><span className="opacity-65">故事想法 / 修改要求</span><textarea rows={4} value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="雨夜街头，女孩捡到会发光的信封。或只改第二镜，换成近景" className="resize-y rounded-lg border bg-transparent px-2 py-1.5 outline-none" style={{ borderColor: theme.node.stroke, color: theme.node.text }} /></label>
                <div className="space-y-2"><label className="grid gap-1"><span className="opacity-65">分镜数</span><select aria-label="分镜数" value={count} onChange={(event) => setCount(Number(event.target.value))} className="rounded-lg border bg-transparent px-2 py-1.5" style={{ borderColor: theme.node.stroke, color: theme.node.text }}>{Array.from({ length: MAX_GENERATIONS }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1} 镜</option>)}</select></label><label className="flex items-center gap-1.5"><input type="checkbox" checked={withVideo} onChange={(event) => setWithVideo(event.target.checked)} />含视频镜</label></div>
            </div>
            <fieldset><legend className="mb-1 font-normal opacity-65" style={{ fontSize: 12, lineHeight: "16px" }}>带入参考（按顺序提交）</legend><div className="flex max-h-24 flex-wrap gap-1 overflow-y-auto">{readyRefs.map((node) => <label key={node.id} className="flex items-center gap-1 rounded-md border px-1.5 py-0.5" style={{ borderColor: theme.node.stroke }}><input type="checkbox" checked={refs.includes(node.id)} onChange={(event) => setRefs(event.target.checked ? [...refs.filter((id) => id !== node.id), node.id] : refs.filter((id) => id !== node.id))} /><span className="max-w-28 truncate">{node.title}</span></label>)}</div>{!readyRefs.length && <p className="opacity-55">画布暂无可带入的成品或文本。</p>}</fieldset>
            <div className="flex flex-wrap gap-2"><button type="button" disabled={busy || !!draft} onClick={prepare} className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 disabled:opacity-45" style={{ borderColor: theme.node.stroke }}><Plus className="size-3.5" />生成导演草案</button>{draft && <button type="button" className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 opacity-70" onClick={() => { setDraft(null); setError(""); setNotice(""); }}><RotateCcw className="size-3" />放弃草案</button>}</div>
            {error && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-2 text-red-600 dark:text-red-300">{error}</p>}
            {notice && <p role="status" className="rounded-lg border p-2 opacity-80" style={{ borderColor: theme.node.stroke }}>{notice}</p>}
            {draft && <section className="space-y-3" aria-label="导演草案预览">
                <div className="flex items-center justify-between"><h3 className="font-medium">{target ? "局部修改 · " + target.title : "新分镜草案"}</h3><span className="opacity-55">{changed.length} 个改动 · {addedEdges.length} 条新连线</span></div>
                {changed.map((node) => <article key={node.id} className="rounded-xl border p-2.5" style={{ borderColor: props.selectedNodeIds.has(node.id) ? theme.node.text : theme.node.stroke }}>
                    <div className="mb-1 flex items-center gap-2"><span className="rounded px-1 py-0.5 text-[10px] opacity-65">{node.type}</span><button type="button" className="underline" onClick={() => props.onLocate(node)}>定位</button><input aria-label="分镜标题" value={node.title} onChange={(event) => setDraft((current) => current && editDraft(current, node.id, { title: event.target.value }))} className="min-w-0 flex-1 rounded border bg-transparent px-1.5 py-1" style={{ borderColor: theme.node.stroke, color: theme.node.text }} /></div>
                    {(node.metadata?.prompt !== undefined || node.metadata?.content !== undefined || mediaKind(node)) && <textarea aria-label="分镜提示词" rows={3} value={node.metadata?.prompt ?? node.metadata?.content ?? ""} onChange={(event) => setDraft((current) => current && editDraft(current, node.id, { prompt: event.target.value }))} className="w-full resize-y rounded border bg-transparent px-1.5 py-1" style={{ borderColor: theme.node.stroke, color: theme.node.text }} />}
                    {node.type === Kind.Video && <label className="mt-1 flex items-center gap-2">时长（秒）<input aria-label="分镜时长" type="number" min={1} max={30} value={node.metadata?.seconds || "5"} onChange={(event) => setDraft((current) => current && editDraft(current, node.id, { seconds: event.target.value }))} className="w-16 rounded border bg-transparent px-1.5 py-1" style={{ borderColor: theme.node.stroke, color: theme.node.text }} /></label>}
                </article>)}
                {addedEdges.length > 0 && <div><h4 className="mb-1 opacity-65">草案连线</h4><ul className="space-y-1">{addedEdges.map((edge) => <li key={edge.id} className="truncate">{nodeTitle(edge.fromNodeId)} → {nodeTitle(edge.toNodeId)}</li>)}</ul></div>}
                <p className="opacity-60">应用编排不扣费，待上游出图并选定版本后可准备下游清单。</p>
                <button type="button" disabled={busy || (!changed.length && !addedEdges.length)} onClick={() => void commit()} className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-medium disabled:opacity-45" style={{ borderColor: theme.node.stroke }}>{busy ? <LoaderCircle className="size-3.5 animate-spin" /> : <Play className="size-3.5" />}确认编排并落图</button>
                {hasDeletes && impact && <div className="space-y-1 border-t pt-2" style={{ borderColor: theme.node.stroke }}>
                    <p>单独删除 {impact.nodes.length} 个节点、{impact.connections.length} 条连线</p>
                    {impact.nodes.map(n => <p key={n.id}>{n.title}</p>)}
                    {impact.connections.map(e => <p key={e.id}>{nodeTitle(e.fromNodeId)} → {nodeTitle(e.toNodeId)}</p>)}
                    <button type="button" disabled={busy || !!changed.length || !!addedEdges.length} className="inline-flex items-center gap-1 underline disabled:opacity-40" onClick={async () => {
                        if (await props.onDelete(draft.deleteNodes, draft.deleteEdges)) { setDraft(null); setNotice("已删除，可撤销"); }
                    }}><Trash2 className="size-3" />单独确认删除</button>
                </div>}
            </section>}
            {lastIds.some(id => props.nodes.some(n => n.id === id)) && <div className="space-y-1">
                <h3>本次编排 · 点击定位</h3>
                {lastIds.map(id => props.nodes.some(n => n.id === id) && <button type="button" key={id} onClick={() => props.onFocusNode(id)} className="block max-w-full truncate underline">{nodeTitle(id)}</button>)}
                <button type="button" disabled={busy} className="underline" onClick={() => void generateSelected(new Set(lastIds.filter(id => !nodeById(id)?.metadata?.content)))}>准备本轮未生成镜头</button>
            </div>}
            {focused && selected && <section className="space-y-2 border-t pt-2" style={{ borderColor: theme.node.stroke }}>
                <h3>{focused.title} · 版本对比</h3>
                <select aria-label="对比版本" className="w-full bg-transparent" value={selected.id} onChange={e => setCompareId(e.target.value)}>
                    {available.map((v, i) => <option key={v.id} value={v.id}>版本 {i + 1} · {v.model || "原素材"} {v.id === meta(focused).directorCurrent ? "（当前）" : ""}</option>)}
                </select>
                <div className="grid grid-cols-2 gap-1">
                    {focused.metadata?.content && <VersionPreview node={focused} label="当前" />}
                    <VersionPreview node={{ ...focused, metadata: selected }} label="对比" />
                </div>
                <p className="line-clamp-4 opacity-65">{selected.prompt}</p>
                <div className="flex gap-3">{[false,true].map(separate => <button key={String(separate)} type="button" className="underline" onClick={() => {
                    try {
                        const result = restoreVersion(focused, selected.id, separate);
                        const nodes = separate ? [...base.nodes, result] : base.nodes.map(n => n.id === result.id ? result : n);
                        props.onApply({ ...base, nodes });
                        props.onFocusNode(result.id);
                    } catch (cause) { setError(cause instanceof Error ? cause.message : "版本不可用"); }
                }}>{separate ? "分离为新节点" : selected.id === meta(focused).directorCurrent ? "选定此版本" : "恢复此版本"}</button>)}</div>
                {meta(focused).directorPick === "pending" && <p>下游等待选定版本</p>}
            </section>}
            <div className="border-t pt-3" style={{ borderColor: theme.node.stroke }}>
                <button type="button" disabled={busy || !props.selectedNodeIds.size} onClick={() => void generateSelected()} className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 disabled:opacity-45" style={{ borderColor: theme.node.stroke }}><Play className="size-3.5" />生成已选节点 ({props.selectedNodeIds.size})</button>
                <p className="mt-1 opacity-55">已选节点可单独核对引用、上游版本与费用；不会隐式重做其他镜头。</p>
            </div>
        </div>
    </aside>;
}

function VersionPreview({ node, label }: { node: CanvasNodeData; label: string }) {
    const { content, storageKey } = node.metadata || {};
    const [url, setUrl] = useState(content || "");
    const kind = mediaKind(node);
    useEffect(() => {
        let cancelled = false;
        const resolve = kind === Kind.Image ? resolveImageUrl : resolveMediaUrl;
        void resolve(storageKey, content).then(result => { if (!cancelled) setUrl(result); }).catch(() => { if (!cancelled) setUrl(""); });
        return () => { cancelled = true; };
    }, [content, storageKey, kind]);
    return <div className="min-w-0">{label}
        {!url ? <p>素材暂不可用</p> : kind === Kind.Image ? <img src={url} alt={label} className="max-h-36 w-full object-contain" /> : kind === Kind.Video ? <video src={url} controls className="w-full" /> : <audio src={url} controls className="w-full" />}
    </div>;
}
