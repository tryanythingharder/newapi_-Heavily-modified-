"use client";

import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { ArrowRight, ChevronDown, Clapperboard, Image as Photo, ImagePlus, KeyRound, LoaderCircle, Plus, RotateCcw, SlidersHorizontal, Volume2, VolumeX, X } from "lucide-react";
import { Popover } from "radix-ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { useStudioDownload } from "@/hooks/use-studio-download";
import { GatewayTokenSelector } from "@/components/gateway-token-selector";
import { ModelPicker } from "@/components/model-picker";
import { gatewayTokenId } from "@/lib/gateway-models";
import { fetchStudioPrices } from "@/services/api/studio-pricing";
import { selectableChannelModels, useConfigStore } from "@/stores/use-config-store";
import { useStudioTasks } from "@/stores/studio-tasks";
import type { StudioInput } from "@/stores/studio-types";
import { useStudioScope, type Scope } from "./use-studio-scope";
import { PreviewStage } from "./preview-stage";
import { useCreationEditor, type Choice } from "./use-creation-editor";
import { checkImages, compatibleParams, mediaProblem, roleName } from "./creation-draft";
import { submitCreation, type CreationBatch } from "./creation-batch";
import { MediaPicker } from "./media-picker";
import { lastMode } from "./studio-session";
import { studioCapabilities } from "./capabilities";
import { studioQuote, type StudioQuote } from "./price-estimate";
import type { MediaKind } from "./store";
import { useToast } from "./ui";
import { loadWorksPage, resolveWork, type LibraryItem } from "./works-library";
import s from "./workbench.module.css";

const modeLabel = { image: "图片", video: "视频" };
const qualities: Record<string, string> = { auto: "自动", adaptive: "自适应", low: "低", medium: "标准", high: "高清", xhigh: "超清", max: "最高" };
function mediaLabel(value: string) { return qualities[value] || (/^\d+$/.test(value) ? value + "p" : value.toUpperCase()); }

export default function StudioWorkbench(props: { initialMode?: MediaKind; redirectLegacy?: boolean }) {
    const scope = useStudioScope();
    const requested = useSearchParams().get("mode");
    if (!scope || props.redirectLegacy) return <p role="status" className="p-6 text-sm">正在准备创作台…</p>;
    const mode = requested === "video" || requested === "image" ? requested : props.initialMode ?? lastMode(scope);
    return <Editor key={scope.session.namespace + ":" + scope.session.revision} scope={scope} mode={mode} />;
}

function Decision({ choice, close }: { choice: Choice; close: () => void }) {
    const dialog = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        const el = dialog.current!;
        el.showModal();
        return () => el.close();
    }, []);
    return <dialog ref={dialog} className={s.decision} aria-labelledby="decision-title" aria-describedby="decision-detail"
        onCancel={e => { e.preventDefault(); close(); }} onClick={e => { if (e.target === e.currentTarget) close(); }}>
        <div><h2 id="decision-title">{choice.title}</h2><p id="decision-detail">{choice.detail}</p>
            <div className={s.actions}>
                {choice.actions.map(action => <button key={action.label} onClick={() => { close(); action.run(); }}>{action.label}</button>)}
                <button autoFocus onClick={close}>{choice.actions.length ? "取消" : "知道了"}</button>
            </div>
        </div>
    </dialog>;
}

function Editor({ scope, mode }: { scope: Scope; mode: MediaKind }) {
    const { session, active } = scope;
    const editor = useCreationEditor(scope, mode);
    const { draft, editable, issue, reading, prompt, choice, setChoice, notice, setNotice, update } = editor;
    const toast = useToast();
    const imageDownload = useStudioDownload(active);
    const config = useConfigStore(state => state.config);
    const gateway = useConfigStore(state => state.gateway);
    const tasks = useStudioTasks(state => state.tasks);
    const ready = useStudioTasks(state => state.ready);
    const [busy, setBusy] = useState(false);
    const [picker, setPicker] = useState("");
    const [settings, setSettings] = useState(false);
    const [refresh, setRefresh] = useState(0);
    const [batches, setBatches] = useState<CreationBatch[]>([]);
    const [works, setWorks] = useState<LibraryItem[]>([]);
    const [loadError, setLoadError] = useState(false);
    const bench = useRef<HTMLElement>(null);
    const file = useRef<HTMLInputElement>(null);
    const uploadRole = useRef("reference");
    const composing = useRef(false);
    const controller = useRef<AbortController | null>(null);
    const video = mode === "video";
    const model = video ? config.videoModel : config.imageModel || config.model;
    const channelId = video ? config.videoChannelId : config.imageChannelId;
    const caps = studioCapabilities(mode, model);
    const token = gateway?.tokens.find(item => item.id === gatewayTokenId(channelId));
    const catalog = useConfigStore(state => token && state.gatewayCatalogs[token.id]);
    const embedded = gateway?.embedded && gateway?.authenticated;
    const channel = config.localChannels.find(c => c.id === channelId);
    const available = !!channel && (embedded || channel.protocol === (video ? "88api" : "openai")) && selectableChannelModels(channel, mode).includes(model);
    const currentBatches = batches.filter(b => b.mode === mode);
    const docked = !!currentBatches.length;
    const count = video ? 1 : draft.count;
    const refCount = draft.refs.length;
    const frame = video ? draft.refs.find(ref => ref.role === "first_frame") : undefined;
    const { data: pricing } = useQuery({
        queryKey: ["studio", "public-pricing", gateway?.userId], enabled: !!(embedded && token && model), staleTime: 60_000,
        queryFn: ({ signal }) => fetchStudioPrices(signal),
    });
    const quote: StudioQuote = useMemo(() => {
        if (!embedded || !pricing || !token) return { text: embedded ? "公开价格暂不可用，按主站规则结算" : "按渠道实际用量结算" };
        return studioQuote({ model, channelId, kind: mode, count, seconds: video ? draft.seconds : undefined, resolution: draft.quality }, token.group, pricing.pricing, pricing.status);
    }, [embedded, pricing, token, model, channelId, mode, count, video, draft.seconds, draft.quality]);

    // A task progress update must not trigger a scan of the local gallery.
    const completed = JSON.stringify([...new Set(tasks.filter(t => t.accountKey === session.namespace && t.status === "success" && t.workId && t.kind === mode && t.input?.source === "studio" &&
        currentBatches.some(b => b.id === t.batchId)).map(t => t.workId!))]);
    useEffect(() => {
        let canceled = false;
        const live = () => !canceled && active();
        const ids = JSON.parse(completed) as string[];
        const recent = loadWorksPage(session.accountKey, live, { page: 0, pageSize: 8, filter: mode, search: "", newestFirst: true }).catch(() => null);
        void Promise.all([recent, Promise.all(ids.map(id => resolveWork(id, session.accountKey, live).catch(() => null)))]).then(([page, results]) => {
            if (!live()) return;
            const unique = new Map<string, LibraryItem>();
            for (const item of [...(page?.items || []), ...results]) if (item?.url && item.kind === mode) unique.set(item.id, item);
            setWorks([...unique.values()].sort((a, b) => b.createdAt - a.createdAt));
            setLoadError(!page || results.some((item,i) => !item?.url || item.id !== ids[i]));
        });
        return () => { canceled = true; };
    }, [completed, mode, active, session.accountKey, refresh]);
    useEffect(() => {
        setSettings(false); setPicker("");
        return () => controller.current?.abort();
    }, [mode]);
    useEffect(() => {
        const viewport = window.visualViewport;
        if (!viewport) return;
        const resize = () => {
            const el = bench.current;
            if (el && viewport.scale === 1) el.style.setProperty("--visible-height", Math.max(0, viewport.height + viewport.offsetTop - el.getBoundingClientRect().top) + "px");
        };
        resize();
        viewport.addEventListener("resize", resize);
        viewport.addEventListener("scroll", resize);
        return () => { viewport.removeEventListener("resize", resize); viewport.removeEventListener("scroll", resize); };
    }, []);

    const compatible = compatibleParams(draft, mode, model);
    const problem = !editable || !ready ? "正在恢复草稿和任务…" : reading ? "正在检查图片…"
        : gateway?.embedded && (!embedded || !gateway.usable || !token) ? "请先选择可用令牌和分组"
        : embedded && catalog?.status !== "ready" ? catalog?.status === "loading" ? "正在读取模型目录…" : "模型目录不可用，请检查令牌和分组"
        : !model || !available ? "请选择可用的" + modeLabel[mode] + "模型"
        : compatible.labels.length ? "当前模型需要调整参数" : mediaProblem(draft, mode, model);
    const signature = useMemo(() => ({ mode, model, channelId, draft, group: token?.group, available, problem, pricing }),
        [mode, model, channelId, draft, token?.group, available, problem, pricing]);
    const latest = useRef(signature);
    latest.current = signature;
    const disabled = busy || !!problem || !draft.prompt.trim();
    async function submit() {
        if (disabled || controller.current || !active() || composing.current || useStudioTasks.getState().review) return;
        const operation = new AbortController();
        controller.current = operation;
        const valid = () => !operation.signal.aborted && active() && latest.current === signature;
        setBusy(true);
        try {
            const checked = await checkImages(draft.refs, valid);
            if (!valid()) return;
            if (checked.some((ref, i) => (draft.refs[i].bytes && draft.refs[i].bytes !== ref.bytes) || formatMismatch(ref.type))) {
                setNotice("参考图已变化或格式不兼容，请重新添加。"); return;
            }
            const submitted = Array.from({ length: count }, (_, i): StudioInput => ({
                source: "studio", kind: mode, label: modeLabel[mode] + "创作" + (count > 1 ? " " + (i + 1) : ""), prompt: draft.prompt.trim(), model,
                channelId, size: draft.size, quality: draft.quality, seconds: video ? draft.seconds : undefined, audio: video ? draft.audio : undefined,
                refs: draft.refs, parentId: draft.refs.find(ref => ref.workId)?.workId, targetId: "studio:" + mode,
            }));
            const result = await submitCreation(submitted, session.namespace, valid, operation.signal);
            if (!result.ok || !active() || operation.signal.aborted) return;
            const batch = result.batch;
            if (batch) {
                setBatches(old => [batch, ...old]);
                setNotice("");
                if (bench.current) bench.current.scrollTop = 0;
            } else { setNotice("任务已入队，请在任务列表查看。"); useStudioTasks.setState({ open: true }); }
        } catch (err) { if (valid()) toast(err instanceof Error ? err.message : "无法发起生成，请检查模型与素材。", "error"); }
        finally { if (controller.current === operation) { controller.current = null; if (active()) setBusy(false); } }
    }
    const formatMismatch = (type: string) => video && /^veo-/i.test(model) && type === "image/webp";
    const hasRole = (role: string) => draft.refs.some(r => r.role === role);
    const params = <>
        <label><span>画幅</span><select aria-label="画幅" disabled={!caps.sizes.length} value={draft.size} onChange={e => update({ size: e.target.value })}>
            {!caps.sizes.includes(draft.size) && <option disabled value={draft.size}>{draft.size}</option>}
            {caps.sizes.map(v => <option key={v} value={v}>{qualities[v] || v}</option>)}
        </select><ChevronDown size={13}/></label>
        <label><span>{video ? "清晰度" : "画质"}</span><select aria-label={video ? "视频分辨率" : "图片画质"} disabled={!caps.qualities.length} value={draft.quality} onChange={e => update({ quality: e.target.value })}>
            {!caps.qualities.includes(draft.quality) && <option disabled value={draft.quality}>{mediaLabel(draft.quality)}</option>}
            {caps.qualities.map(v => <option key={v} value={v}>{mediaLabel(v)}</option>)}
        </select><ChevronDown size={13}/></label>
        <label><span>{video ? "时长" : "数量"}</span><select aria-label={video ? "视频时长" : "图片数量"} disabled={video && !caps.seconds.length} value={video ? draft.seconds : count}
            onChange={e => update(video ? { seconds: Number(e.target.value) } : { count: Number(e.target.value) })}>
            {video && !caps.seconds.includes(draft.seconds) && <option disabled value={draft.seconds}>{draft.seconds} 秒</option>}
            {(video ? caps.seconds : [1, 2, 3, 4]).map(v => <option key={v} value={v}>{v}{video ? " 秒" : " 张"}</option>)}
        </select><ChevronDown size={13}/></label>
        {video && caps.audio && <button role="switch" aria-label="生成伴音" aria-checked={draft.audio} onClick={() => update({ audio: !draft.audio })}>
            {draft.audio ? <Volume2 size={16}/> : <VolumeX size={16}/>}伴音{draft.audio ? "开" : "关"}</button>}
    </>;
    return <main ref={bench} className={s.bench} data-docked={docked} aria-label="AI 创作台" onDragOver={e => e.preventDefault()}
        onDrop={e => { e.preventDefault(); if (!choice && !picker) editor.addFiles(Array.from(e.dataTransfer.files)); }}>
        <div className={s.content}>
            <h1 className={s.title}>今天想创作什么？</h1>
            <section className={s.composer} aria-label="创作输入" onPaste={e => {
                const files = Array.from(e.clipboardData.files).filter(f => f.type.startsWith("image/"));
                if (files.length) { e.preventDefault(); editor.addFiles(files); }
            }}>
                <input ref={file} type="file" aria-label="上传本机图片" accept="image/png,image/jpeg,image/webp" hidden onChange={e => editor.addFiles(Array.from(e.target.files || []), uploadRole.current)} />
                <div className={s.top}>
                    <div className={s.modes} role="group" aria-label="创作模式">{(["image", "video"] as const).map(k => <button key={k} aria-pressed={k === mode} onClick={() => editor.switchMode(k)}>
                        {k === "image" ? <Photo size={16}/> : <Clapperboard size={16}/>} {modeLabel[k]}</button>)}</div>
                    <ModelPicker config={config} value={model} capability={mode} channelId={channelId} hideChannelName tokenScoped={!!gateway?.embedded} placeholder={video ? "选择视频模型" : "选择图片模型"}
                        onMissingConfig={() => toast("请先在原工具中配置本地模型，或通过主站进入创作台")} className={s.model} onChange={editor.changeModel}/>
                    {gateway?.embedded && <Popover.Root key={mode}>
                        <Popover.Trigger className={s.token} aria-label="令牌与分组" title={token ? token.name + " · " + token.group : "选择令牌与分组"}><KeyRound size={15}/><span>{token?.name || "令牌"}</span><ChevronDown size={12}/></Popover.Trigger>
                        <Popover.Content className={s.panel} collisionPadding={12} sideOffset={8} aria-label="令牌与分组" onInteractOutside={e => { if ((e.target as Element)?.closest?.(".ant-select-dropdown")) e.preventDefault(); }}>
                            <h2>令牌与分组</h2><GatewayTokenSelector capability={mode}/>
                        </Popover.Content>
                    </Popover.Root>}
                    <div className={s.meta}>
                        <span>{!editable ? "恢复中" : issue === "write" ? "保存失败" : issue ? "临时草稿" : "自动保存"}</span>
                        {(draft.prompt || refCount > 0) && <button aria-label="清空当前草稿" title="清空当前草稿" onClick={editor.clear}><RotateCcw size={14}/>清空</button>}
                    </div>
                </div>
                <div className={s.inputRow}>
                    <div className={s.attachments} aria-label="参考素材" role="group">
                        {draft.refs.map((ref,i) => <div key={ref.id + i} className={s.thumb}>
                            {ref.dataUrl || ref.url ? <img alt={roleName[ref.role] + " · 第 " + (i+1) + " 张素材"} src={ref.dataUrl || ref.url}/> : <span>{ref.missing ? "图片失效" : "恢复中…"}</span>}
                            <button aria-label={"移除第 " + (i+1) + " 张素材"} onClick={() => update({ refs: draft.refs.filter((_,n) => n !== i), ...(ref.role === "first_frame" ? { firstFrameAt: undefined } : {}) })}><X size={14}/></button>
                            {video && <select aria-label={"第 " + (i+1) + " 张参考图用途"} value={ref.role} onChange={e => editor.changeRole(i, e.target.value)}>
                                <option value="reference">参考</option><option value="first_frame" disabled={!caps.firstFrame}>首帧</option><option value="last_frame" disabled={!caps.lastFrame}>尾帧</option></select>}
                        </div>)}
                        {video && ["first_frame", "last_frame"].map((role,i) => (i ? caps.lastFrame : caps.firstFrame) && <button key={role} className={s.add} disabled={reading || !editable || (!hasRole(role) && refCount >= caps.maxRefs)}
                            onClick={() => setPicker(role)}><Plus size={16}/>{hasRole(role) ? "换" : ""}{roleName[role]}</button>)}
                        <button className={s.add} aria-label="添加参考图或文字素材" title="最近作品、我的素材或本机图片" disabled={!editable || reading} onClick={() => setPicker("reference")}>
                            <ImagePlus size={19}/>{refCount ? refCount + "/" + caps.maxRefs : "参考图"}</button>
                    </div>
                    <textarea ref={prompt} aria-label="提示词" disabled={!editable} value={draft.prompt} onChange={e => update({ prompt: e.target.value })}
                        onCompositionStart={() => { composing.current = true; }} onCompositionEnd={() => { composing.current = false; }}
                        onKeyDown={e => { if (!composing.current && !e.nativeEvent.isComposing && e.keyCode !== 229 && !e.repeat && e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void submit(); } }}
                        placeholder={video ? "描述画面里的动作、镜头和节奏…" : "描述你想创作的画面，或添加参考图…"}/>
                </div>
                <div className={s.bottom}>
                    <div className={s.params}>{params}</div>
                    <button className={s.settings} aria-label="创作参数" onClick={() => setSettings(true)}><SlidersHorizontal size={16}/><span>{qualities[draft.size] || draft.size} · {video ? draft.seconds + " 秒" : count + " 张"}</span></button>
                    <div className={s.send}>
                        <span className={s.price} title={quote.text}>预计费用<strong>{quote.amount === undefined ? "按用量结算" : quote.currency + new Intl.NumberFormat("zh-CN", { maximumSignificantDigits: 8 }).format(quote.amount)}</strong></span>
                        <button className={s.generate} disabled={disabled} title={problem || (!draft.prompt.trim() ? "请先填写提示词" : "核对费用后提交 · ⌘ / Ctrl + Enter")} aria-describedby="studio-status" onClick={() => void submit()}>
                            {busy ? "准备中…" : "生成" + modeLabel[mode]}{busy ? <LoaderCircle className="animate-spin" size={16}/> : <ArrowRight size={17}/>}</button>
                    </div>
                </div>
                {issue && <p role="alert" className={s.warning}>{issue === "write" ? "保存失败，检查本机空间后继续编辑可重试。" : "本地草稿读取异常，已保留原记录。本次编辑仅留在当前页面。"}</p>}
                {(notice || editor.undo) && <div className={s.notice} role="status">{notice}{editor.undo && <button onClick={editor.undo}>撤销</button>}{notice && <button aria-label="收起提示" onClick={() => setNotice("")}><X size={16}/></button>}</div>}
                <div className={s.status} id="studio-status" role="status" data-visible={!!problem}>{problem || (draft.prompt.trim() ? "生成前将核对模型、素材和费用" : "请先填写提示词")}
                    {!!compatible.labels.length && !!caps.sizes.length && <button onClick={() => update(compatible.draft)}>确认{compatible.labels.join("、")}</button>}
                </div>
            </section>
            <PreviewStage key={mode} mode={mode} imageDownload={imageDownload} firstFrame={frame} firstFrameAt={draft.firstFrameAt}
                works={works.filter(w => w.kind === mode)} batches={currentBatches} namespace={session.namespace} loadError={loadError}
                insert={editor.insert} reuse={editor.reuse} toVideo={item => editor.useImage(item, "video", "first_frame")}
                reference={item => editor.useImage(item, mode, "reference")} refresh={() => setRefresh(n => n+1)}/>
        </div>
        {choice && <Decision choice={choice} close={() => setChoice(undefined)}/>}
        {picker && <MediaPicker scope={scope} title={"添加" + roleName[picker]} used={refCount - Number(picker !== "reference" && hasRole(picker))} max={caps.maxRefs}
            onClose={() => setPicker("")} onPick={image => editor.pick(image, picker)} onText={picker === "reference" ? editor.insert : undefined}
            onFile={() => { if (file.current) { uploadRole.current = picker; file.current.value = ""; file.current.multiple = picker === "reference"; file.current.click(); } }}/>}
        {settings && <ParameterSheet close={() => setSettings(false)}>{params}</ParameterSheet>}
        {imageDownload.dialog}
    </main>;
}

function ParameterSheet({ children, close }: { children: React.ReactNode; close: () => void }) {
    const sheet = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        const dialog = sheet.current!;
        dialog.showModal();
        return () => dialog.close();
    }, []);
    return <dialog ref={sheet} className={s.sheet} aria-label="创作参数" onCancel={e => { e.preventDefault(); close(); }} onClick={e => { if (e.target === e.currentTarget) close(); }}>
        <div><header><h2>创作参数</h2><button onClick={close}>完成</button></header><div className={s.params}>{children}</div></div>
    </dialog>;
}
