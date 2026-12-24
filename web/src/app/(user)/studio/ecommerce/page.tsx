"use client";

import { Boxes, Camera, ChevronDown, Download, History, Images, LoaderCircle, Plus, RotateCcw, ShieldCheck, Shirt, SlidersHorizontal, Sparkles } from "lucide-react";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useStudioDownload } from '@/hooks/use-studio-download';
import { ReviewGrid } from './pair-grid';
import { ShootPicker, FitEditor } from './shoot-picker';
import { resolveImageUrl } from '@/services/image-storage';
import { resolveWork } from '../works-library';

import ui from "../workspace.module.css";
import s from "./shop.module.css";
import { GatewayTokenSelector } from "@/components/gateway-token-selector";
import { ModelPicker } from "@/components/model-picker";
import { useCreateMediaProject } from "@/app/(user)/canvas/use-create-media-project";

import { useConfigStore } from "@/stores/use-config-store";
import { submitStudio, useStudioTasks } from "@/stores/studio-tasks";
import { studioCapabilities } from "../capabilities";
import { StudioPrice } from "../price";
import { Modal, useToast } from "../ui";
import { identityLabel, identityOf, pending, problem, type Flow, type Line, type Settings, type Target, pairings, shotCount, sizeFor } from "./plan";
import { References, titles, type ReferenceActions } from "./references";
import { IncomingWork } from "./incoming-work";
import { useBatches, useResults } from "./use-batches";
import { useStudioScope, type Scope } from "../use-studio-scope";
import { BatchBoard } from "./batch-board";
import { IdentityPanel } from "./identity-panel";
import { BatchQueue, submissionInputs } from "./batch-queue";

const qualityNames: Record<string, string> = { low: "低", medium: "标准", high: "高清", xhigh: "超高清", max: "最高" };
const statusLabel: Record<string, string> = { queued: "待提交", submitting: "正在提交", running: "生成中", success: "已完成", failed: "失败", uncertain: "待核实", paused: "查询暂停", unsaved: "已生成 · 待保存", stopped: "已停止" };

export default function EcommercePage() {
    const scope = useStudioScope();
    if (!scope) return <p role="status" className="p-6 text-sm">正在确认当前账号…</p>;
    return <Suspense fallback={<p className="p-6 text-sm">读取批次…</p>}>
        <Workspace scope={scope} key={scope.session.namespace + ":" + scope.session.revision} />
    </Suspense>;
}

function Workspace({ scope }: { scope: Scope }) {
    const router = useRouter();
    const workId = useSearchParams().get("workId");
    const references = useRef<ReferenceActions>(null);
    const board = useRef<HTMLDivElement>(null);
    const controls = useRef<HTMLDivElement>(null);
    const toast = useToast();
    const { active } = scope;
    const ready = useStudioTasks((s) => s.ready);
    const embedded = useConfigStore((state) => state.gateway?.embedded);
    const config = useConfigStore((state) => state.config);
    const updateConfig = useConfigStore((state) => state.updateConfig);
    const model = config.imageModel || config.model;
    const channelId = config.imageChannelId;
    const caps = useMemo(() => studioCapabilities("image", model), [model]);
    const sizes = useMemo(() => caps.sizes.filter((value) => value !== "auto"), [caps.sizes]);
    const quality = caps.qualities.includes(config.quality) && config.quality !== "auto" ? config.quality : caps.qualities.includes("medium") ? "medium" : caps.qualities.find((v) => v !== "auto") || "";
    const settings: Settings = { model, channelId, quality, maxRefs: caps.maxRefs, sizes, qualities: caps.qualities };
    const book = useBatches(scope);
    const { batch, items, batches, patch, switchTo, create, save, error } = book;
    const [busy, setBusy] = useState(false);
    const [shown, setShown] = useState<Record<string, string>>({});
    const {download,busy:downloading,dialog}=useStudioDownload(active);
    const [view,setView]=useState('画廊');
    const [filter,setFilter]=useState('全部');
    const [inputs,setInputs]=useState<string[]>([]);
    const [compare, setCompare] = useState("");
    const [trialId, setTrialId] = useState("");
    const [panel, setPanel] = useState<"batch" | "identity" | "lines" | "model" | "">("");
    useEffect(() => {
        setPanel(""); setFilter("全部"); setCompare(""); setTrialId("");
    }, [batch?.id]);
    const submitting = useRef(false);
    const current = useRef(batch);
    current.current = batch;

    const allIds = useMemo(() => items.flatMap((item) => item.versions), [items]);
    const { works, reload } = useResults(allIds, scope);
    const { works: incoming } = useResults(workId ? [workId] : [], scope);
    const createMediaProject = useCreateMediaProject();
    const missing = pending(items);
    const allTargets = items.filter((item) => item.latest || item.versions.length);
    const results = useRef<HTMLElement>(null);
    const check = !ready ? "正在恢复任务…" : batch && missing.length ? problem(batch, missing, settings) : "";

    // 模型切换后只保留已知可选项；未核实能力的模型禁用提交，不显示虚假的尺寸。
    useEffect(() => {
        if (!batch) return;
        const nextSize = sizes[0];
        if (!nextSize) return;
        const lines = batch.lines.map((line) => sizes.includes(line.size) ? line : { ...line, size: sizeFor(line, sizes) });
        if (lines.some((line, i) => line.size !== batch.lines[i].size)) patch({ lines });
    }, [batch, sizes, patch]);

    async function submit(chosen: Target[], sample = false) {
        if (!batch || !ready || submitting.current || !chosen.length || !active()) return;
        const valid = () => {
            const now = useConfigStore.getState().config;
            return active() && current.current === batch && now.quality === config.quality &&
                (now.imageModel || now.model) === model && now.imageChannelId === channelId;
        };
        submitting.current = true;
        setBusy(true);
        try {
            const inputs = submissionInputs(batch, chosen, settings, sample);
            if (!await save() || !valid()) return;
            if (await submitStudio(inputs, valid) && active()) {
                results.current?.scrollIntoView({ block: "start" });
                setShown((old) => Object.fromEntries(Object.entries(old).filter(([id]) => !chosen.some((t) => t.id === id))));
            }
        } catch (cause) { if (active()) toast(cause instanceof Error ? cause.message : "提交失败，请检查模型或任务记录", "error"); }
        finally { submitting.current = false; setBusy(false); }
    }

    // 费用确认统一由 submitStudio 处理。
    function ask(chosen: Target[], sample = false) {
        if (!busy) void submit(chosen, sample);
    }

    function setFlow(flow: Flow, id?: string) {
        if (id || batch?.flow !== flow) {
            switchTo(flow, id);
        }
        router.replace("/studio/ecommerce?flow=" + flow, { scroll: false });
    }

    const compared = items.find(item=>item.versions.includes(compare));
    useEffect(()=>{
        setInputs([]);
        if (!compare || !compared || !batch) return;
        let cancelled=false;
        const refs = batch.snapshots?.[compared.id]?.refs || compared.latest?.input?.refs || [];
        void Promise.all(refs.filter(r=>['model','product','garment'].includes(r.role)).map(async ref=>{
            try { return (ref.storageKey ? await resolveImageUrl(ref.storageKey) : ref.workId ? (await resolveWork(ref.workId,scope.session.accountKey,active))?.url : ref.dataUrl) || ''; }
            catch {return '';}
        })).then(urls=>{if(!cancelled && active())setInputs(urls)});
        return ()=>{cancelled=true};
    },[compare,compared,batch,scope,active]);

    if (error && !batch) return <p role="alert" className="p-6 text-sm">{error}</p>;
    if (!batch) return <main className="grid h-full place-items-center bg-background text-sm text-muted-foreground"><LoaderCircle className="mr-2 size-4 animate-spin" />正在读取本账号的批次草稿…</main>;

    const canSubmit = !busy && !check && missing.length > 0;
    const checkedLine = (line: Line) => patch({ lines: batch.lines.map((item) => item.key === line.key ? line : item) });
    const pairs = pairings(batch);
    const identity = identityOf(batch);
    const selectedWork = (id:string) => {
        const item=works[id];
        const target=allTargets.find(t=>t.versions.includes(id));
        // 即使预览读取失败，也保留原序号，让下载器按本账号的准确作品 ID 重试。
        const prompt = target ? target.label+' · v'+(target.versions.length-target.versions.indexOf(id)) : '';
        return {id, kind:'image' as const, logId:item?.logId, prompt};
    };
    const reviewed = allTargets.filter(t=>{
        if(filter==='全部')return true;
        if(filter==='已锁定')return !!t.lock;
        if(filter==='未完成')return !t.versions.length;
        if(filter==='失败')return t.latest?.status==='failed';
        if(filter==='已停止')return t.latest?.status==='stopped';
        if(filter==='已选')return t.versions.some(v=>batch.selected.includes(v));
        return t.versions.some(v=>batch.notes?.[v]===filter);
    });
    const comparing = works[compare];
    const visibleSelected = batch.selected.filter((id) => allIds.includes(id));

    const fashion = batch.flow === "fashion";
    const sample = missing.find((item) => item.id === trialId) ?? missing[0];
    const trialProblem = sample && problem(batch, [sample], settings);
    const price = (count: number) => <StudioPrice model={model} channelId={channelId} kind="image" count={count} resolution={quality} fallback="费用待核实" />;

    const detailRequired = batch.lines.some((line) => line.key === "detail" && line.checked);
    const required = fashion ? ["garment", "model"] : detailRequired ? ["product", "detail"] : ["product"];
    const nextRole = required.find((role) => !batch.shots.some((shot) => shot.role === role && shot.dataUrl));
    const hasInputs = !nextRole;
    const invalid = missing.flatMap((t) => t.refs).find((ref) => !ref.dataUrl);
    const needed = nextRole || invalid?.role;
    const restoring = needed && batch.shots.some((shot) => shot.role === needed && !shot.dataUrl && !shot.missing);
    const needModel = !model || !sizes.length || !quality || settings.maxRefs < required.length;
    const pendingIds = new Set(missing.map((item) => item.id));

    // 队列只展示当前搭配的目标；归档历史和未勾选且无记录的镜头仍保留在审片结果中。
    const queueItems = items.filter((item) => !item.archived && (item.line.checked || item.latest || item.versions.length));
    const stateOf = (target: Target) => {
        const status = target.latest?.status;
        if (target.blocked) return statusLabel[status || ""] || "处理中";
        if (target.lock) return "已锁定";
        if (status === "failed" || status === "stopped") return (statusLabel[status] || status) + (target.versions.length ? " · 保留旧版" : "");
        if (target.versions.length) return "已完成";
        if (status) return statusLabel[status] || status;
        return target.line.checked ? "待生成" : "未勾选";
    };
    const actionLabel = (target: Target) => {
        const status = target.latest?.status;
        if (target.lock) return "已锁定";
        if (target.blocked) return "进行中";
        if (pendingIds.has(target.id) && status === "failed") return "重试";
        if (pendingIds.has(target.id) && status === "stopped") return "重提";
        return target.versions.length ? "重做" : "试这张";
    };
    const canAct = (target: Target) => ready && !busy && !target.blocked && !target.lock && !target.archived && (pendingIds.has(target.id) || !!target.versions.length) && !problem(batch, [target], settings);
    const act = (target: Target) => ask([target], !target.versions.length);

    const qualityLabel = qualityNames[quality] || quality || "未选择";

    const selectedLines = batch.lines.filter((line) => line.checked).length;
    const selectedShots = (fashion ? pairs.chosen.length : 1) * shotCount(batch);
    const showDesk = allTargets.length > 0 || (hasInputs && queueItems.length > 0);
    const toggle = (name: typeof panel) => setPanel(panel === name ? "" : name);
    function showSettings(name: "model" | "lines") {
        setPanel(name);
        requestAnimationFrame(() => controls.current?.scrollIntoView({ block: "start" }));
    }
    const noPairs = fashion && !pairs.chosen.length;
    const retryCount = missing.filter((item) => item.latest?.status === "failed" || item.latest?.status === "stopped").length;
    const guidance = needModel ? "请先选择支持参考图的图片模型和画质。"
        : restoring ? "正在恢复参考图…"
        : nextRole === "detail" ? "细节图需要实拍特写，也可以在镜头设置中取消勾选。"
        : nextRole ? (fashion ? "添加衣服和模特后，即可选择搭配。" : "上传商品主图后，即可预览整套出图。")
        : noPairs ? "请在搭配矩阵中选择至少一组。"
        : !selectedLines ? "请至少选择一类镜头。"
        : check || (!sample ? "已跳过已有版本、锁版和未决任务。" : "");

    return <main className={s.page} aria-label="电商摄影">
        <div className={s.scroll}>
            <div className={s.wrap}>
                <header className={s.masthead}>
                    <h1>电商摄影</h1>
                    <div className={ui.tabs + " " + s.flowTabs} role="group" aria-label="电商流程">
                        <button type="button" aria-pressed={fashion} onClick={() => setFlow("fashion")}><Shirt size={17} />批量换装</button>
                        <button type="button" aria-pressed={!fashion} onClick={() => setFlow("goods")}><Boxes size={17} />批量商品图</button>
                    </div>
                    <div className={s.batchPicker}>
                        <select aria-label="切换批次" value={batch.id} onChange={(e) => { const next = batches.find((b) => b.id === e.target.value); if (next) setFlow(next.flow, next.id); }}>
                            {batches.map((b,i) => <option key={b.id} value={b.id}>{b.flow === "fashion" ? "换装" : "商品"} · {b.name || "批次 " + (batches.length - i)}</option>)}
                        </select>
                        <button type="button" aria-label="新建批次" onClick={create}><Plus size={16} />新建</button>
                        {allTargets.length > 0 && <button type="button" aria-label="批次结果" onClick={() => results.current?.scrollIntoView({ block: "start" })}><History size={16} /><span>结果</span></button>}
                    </div>
                </header>
                {error && <p role="alert" className={s.alert}>{error} <button type="button" className={s.toolBtn} onClick={() => void save()}>重试保存</button></p>}
                <div className={s.workflow}>
                    <section className={s.material} aria-label="准备素材">
                        <header className={s.materialHead}>
                            <h2>准备素材</h2>
                            <span className={s.hint}>{fashion ? "支持批量拖入多款衣服和多位模特" : "一件商品，多种镜头"}</span>
                        </header>
                        <References key={batch.id} ref={references} scope={scope} batch={batch} maxRefs={settings.maxRefs} patch={patch} />
                    </section>
                    <ShootPicker key={batch.id} batch={batch} patch={patch} />
                    <div ref={controls} className={s.controls}>
                        <div className={s.tools} role="group" aria-label="创作设置">
                            <button type="button" title="模型与画质" aria-expanded={panel === "model"} onClick={() => toggle("model")}>
                                <SlidersHorizontal size={16} /><span>{model || "选择模型"} · {qualityLabel}</span><ChevronDown size={14} />
                            </button>
                            <button type="button" aria-expanded={panel === "lines"} onClick={() => toggle("lines")}><Camera size={16} />镜头 · {selectedLines} 类<ChevronDown size={14} /></button>
                            {fashion && <button type="button" aria-expanded={panel === "identity"} onClick={() => toggle("identity")}>
                                <ShieldCheck size={16} />{identity.locked ? "模特身份 · " + identityLabel[identity.strength] : "身份约束已关"}<ChevronDown size={14} />
                            </button>}
                            <button type="button" aria-expanded={panel === "batch"} onClick={() => toggle("batch")}>批次设置<ChevronDown size={14} /></button>
                        </div>
                        {panel === "batch" && <section className={s.settings} aria-label="批次设置">
                            <label>批次名<input aria-label="批次名" className={ui.field + " mt-1"} placeholder={fashion ? "春季外套" : "新品套图"} value={batch.name} onChange={(e) => patch({name: e.target.value})} /></label>
                            {fashion && !!pairs.garments.length && <FitEditor batch={batch} patch={patch} />}
                            <p className={s.hint}>批次草稿与身份设置按当前账号保存在本机。</p>
                        </section>}
                        {panel === "model" && <section className={s.settings} aria-label="模型与画质">
                            <div className="min-w-0"><ModelPicker config={config} value={model} capability="image" channelId={channelId} hideChannelName tokenScoped={!!embedded} placeholder="选择图片模型" fullWidth onChange={(value, next) => { updateConfig("imageModel", value); if (next) updateConfig("imageChannelId", next); }} /></div>
                            {embedded && <GatewayTokenSelector capability="image" />}
                            <label>画质<select aria-label="图片画质" value={quality} className={ui.field + " mt-1"} disabled={!caps.qualities.length} onChange={(e) => updateConfig("quality", e.target.value)}>{caps.qualities.filter((v) => v !== "auto").map((v) => <option key={v} value={v}>{qualityNames[v] || v}</option>)}</select></label>
                            <p className={s.hint}>每张出图最多使用 {settings.maxRefs} 张参考图，合计不超过 24 MB。</p>
                        </section>}
                        {panel === "identity" && fashion && <IdentityPanel batch={batch} patch={patch} items={items} />}
                        {panel === "lines" && <section className={s.lines} aria-label="出图清单">
                            <header className={s.linesHead}>
                                <h2 className={s.title}>镜头与出图清单<span>已选 {selectedLines} 类{hasInputs && " · 待出 " + missing.length + " 张"}</span></h2>
                            </header>
                            <div className={s.lineGrid}>{batch.lines.map((line) => {
                                const due = hasInputs ? missing.filter((t) => t.line.key === line.key).length : 0;
                                const needDetail = line.key === "detail" && !batch.shots.some((shot) => shot.role === "detail" && shot.dataUrl);
                                return <article className={s.lineCard} key={batch.id + line.key} data-on={line.checked}>
                                    <div className={s.lineTop}>
                                        <label className={s.lineLabel}><input type="checkbox" aria-label={line.title} checked={line.checked} onChange={e=>checkedLine({...line,checked:e.target.checked})}/>{line.title}</label>
                                        <div className={s.lineConfig}>
                                            <select aria-label={line.title + "数量"} disabled={!line.checked} value={line.count} onChange={(e) => checkedLine({...line, count: Number(e.target.value)})}>{[1,2,3].map((n) => <option key={n} value={n}>{n} 张</option>)}</select>
                                            <select aria-label={line.title + "比例"} disabled={!line.checked || !sizes.length} value={line.size} onChange={(e) => checkedLine({...line, size: e.target.value})}>{sizes.map((size) => <option key={size}>{size}</option>)}</select>
                                        </div>
                                    </div>
                                    <p className={s.lineHint}>{!line.checked ? "未勾选 · 不计入批量张数" : !hasInputs ? "等待补齐素材" : due ? <>{due} 张待出 · {price(due)}</> : "无待补项"}</p>
                                    {needDetail && line.checked && <button type="button" className={s.lineWarn} onClick={() => references.current?.open("detail")}>补充细节实拍</button>}
                                    <details><summary>编辑提示词</summary><textarea className={ui.field} aria-label={line.title + "提示词"} rows={5} value={line.prompt} onChange={(e) => checkedLine({...line, prompt:e.target.value})} /></details>
                                </article>;
                            })}</div>
                        </section>}
                    </div>
                    {hasInputs && <div ref={board} className={s.boardWrap}>
                        <BatchBoard key={batch.id} batch={batch} patch={patch} items={items} />
                    </div>}
                    <footer className={s.checkout}>
                        <div className={s.checkoutInfo}>
                            {hasInputs && <p className={s.range} aria-label="批量范围">
                                {fashion ? <><span>可搭配 <b>{pairs.all.length}</b> 组</span><span>已选 <b>{pairs.chosen.length}</b> 组 · {selectedShots} 张</span></>
                                    : <span>已选 <b>{selectedLines}</b> 类镜头 · {selectedShots} 张</span>}
                                <span>本次待出 <b>{missing.length}</b> 张</span>
                            </p>}
                            {guidance && <p role="status" className={s.hint}>{guidance}</p>}
                            {!needModel && !needed && sample && <label className={s.trial}>
                                试样目标
                                <select aria-label="选择试样目标" value={sample.id} disabled={busy} onChange={(e) => setTrialId(e.target.value)}>
                                    {missing.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                                </select>
                            </label>}
                            {retryCount > 0 && <p className={s.hint}>含 {retryCount} 项失败或停止的任务，重提前请确认费用。</p>}
                        </div>
                        {needModel ? <button type="button" className={ui.action} onClick={() => showSettings("model")}>选择模型与画质</button>
                            : needed ? <button type="button" disabled={!!restoring} className={ui.action} onClick={() => references.current?.open(needed)}>
                                <Plus size={17} />{invalid?.role === needed || needed === "detail" ? "补充" : "添加"}{titles[needed]}
                            </button>
                            : noPairs ? <button type="button" className={ui.action} onClick={() => board.current?.scrollIntoView({ block: "start" })}>选择搭配</button>
                            : !selectedLines ? <button type="button" className={ui.action} onClick={() => showSettings("lines")}>选择镜头</button>
                            : sample && <div className={s.checkoutActions}>
                                <div>
                                    <button type="button" className={ui.secondary} disabled={busy || !ready || !!trialProblem} onClick={() => ask([sample], true)}>先试 1 张</button>
                                    <span>试样估价 · {price(1)}</span>
                                </div>
                                <div>
                                    <button type="button" className={ui.action} disabled={!canSubmit} onClick={() => ask(missing)}>
                                        {busy ? <LoaderCircle className="animate-spin" size={17} /> : <Sparkles size={17} />}
                                        {missing.length < selectedShots || retryCount ? "补齐" : "批量生成"} {missing.length} 张
                                    </button>
                                    <span>批量估价 · {price(missing.length)}</span>
                                </div>
                            </div>}
                    </footer>
                </div>
                {showDesk && <section ref={results} aria-label="本批次结果" className={s.desk}>
                    <BatchQueue batch={batch} items={queueItems} stateOf={stateOf} canAct={canAct} actionLabel={actionLabel} onAct={act} />
                    <div className={s.reviewPanel}>
                        <header className={s.reviewHead}>
                            <div>
                                <h2 className={s.panelTitle}>审片结果{allTargets.length ? " · " + allTargets.length + " 项" : ""}</h2>
                                <p className={s.hint}>保留历史版本、锁版与异常标记；选一张可转视频或加入画布，多选可打包下载。</p>
                            </div>
                            <div className={s.reviewActions}>
                                <button type="button" className={s.toolBtn} disabled={downloading || !visibleSelected.length} onClick={() => download(visibleSelected.map(selectedWork))}><Download size={13} />{visibleSelected.length===1?"下载原图":"打包下载"} ({visibleSelected.length})</button>
                                <button type="button" className={s.toolBtn} disabled={visibleSelected.length !== 1 || !works[visibleSelected[0]]} onClick={() => router.push("/studio?mode=video&workId=" + encodeURIComponent(visibleSelected[0]))}>送往视频</button>
                                <button type="button" className={s.toolBtn} disabled={!visibleSelected.length || visibleSelected.some((id) => !works[id])} onClick={() => { const picked = visibleSelected.map((id) => works[id]).filter((work): work is NonNullable<typeof work> => Boolean(work)); if (picked.length) void createMediaProject(picked).catch((cause) => toast(cause instanceof Error ? cause.message : "带入画布失败", "error")); }}>加入画布{visibleSelected.length > 1 ? " (" + visibleSelected.length + ")" : ""}</button>
                            </div>
                        </header>
                        {!allTargets.length ? <div className={s.empty}>
                            <Images size={23} className="shrink-0 text-[var(--ink)]" />
                            <div><h2>等待第一张作品</h2><p>试样完成后，可在这里对照原图、锁定版本或单张重做。</p></div>
                        </div> : <>
                            <div className={s.views}>
                                <div className={s.row} role="group" aria-label="结果视图">{['画廊','矩阵','清单'].map(v=><button type="button" key={v} aria-pressed={view===v} onClick={()=>setView(v)}>{v}</button>)}</div>
                                <select aria-label="筛选审片" value={filter} onChange={e=>setFilter(e.target.value)}>{['全部','未完成','失败','已停止','已锁定','已选','版型异常','颜色异常','细节异常','人物变化'].map(f=><option key={f}>{f}</option>)}</select>
                            </div>
                            {!reviewed.length && <p className={s.hint}>没有符合条件的结果</p>}
                            <ReviewGrid view={view} items={reviewed}>
                                {(target) => {
                                    const versions = target.versions;
                                    const current = shown[target.id] || target.lock || versions[0];
                                    const work = current ? works[current] : undefined;
                                    const busyTask = target.blocked;
                                    const shownId = current;
                                    return <article key={target.id} className={s.resultCard} data-selected={Boolean(shownId && visibleSelected.includes(shownId))}>
                                        <div className={s.resultMedia}>
                                            {work?.url ? <img src={work.url} alt={target.label} /> : work === null ? <button type="button" onClick={reload}>原图不可用，点击重试</button> : <div className={s.resultPlaceholder}>{target.label}<span>{target.latest ? statusLabel[target.latest.status] || target.latest.status : "尚未生成"}</span></div>}
                                            {target.lock && <span className={s.lockBadge}>已锁定</span>}
                                            {work && <label className={s.selectBadge}><input type="checkbox" aria-label={"选定 " + target.label} checked={visibleSelected.includes(shownId)} onChange={(event) => patch({ selected: event.target.checked ? [...new Set([...batch.selected, shownId])] : batch.selected.filter((id) => id !== shownId) })} />选定</label>}
                                        </div>
                                        <div className={s.resultBody}>
                                            <div className={s.resultTop}>
                                                <div className="min-w-0">
                                                    <p className={s.resultTitle}>{target.archived && "历史 · "}{target.label}</p>
                                                    <p className={s.resultMeta}>{target.line.key === "detail" ? "实拍细节" : target.line.size} · {target.latest ? statusLabel[target.latest.status] || target.latest.status : versions.length ? "已完成" : "待生成"} {target.latest?.error ? " · " + target.latest.error : ""}</p>
                                                </div>
                                                {target.lock && <button type="button" className={s.linkBtn} onClick={() => patch({ locked: Object.fromEntries(Object.entries(batch.locked).filter(([id]) => id !== target.id)) })}>解锁</button>}
                                            </div>
                                            {versions.length > 1 && <div className={s.versions}><span>版本</span>{versions.map((id, index) => <button key={id} type="button" className={s.versionBtn} data-active={id === shownId} onClick={() => setShown({ ...shown, [target.id]: id })} title={index === 0 ? "最新结果" : "历史结果"}>{id === target.lock ? "锁定" : index === 0 ? "新" : versions.length - index}{visibleSelected.includes(id) && " ✓"}</button>)}</div>}
                                            <div className={s.cardActions}>
                                                {work && <button type="button" className={s.cardBtn} disabled={downloading} onClick={()=>download([selectedWork(work.id)])}><Download size={12}/>下载原图</button>}
                                                {work?.url && <button type="button" className={s.cardBtn} onClick={() => router.push("/studio?mode=video&workId=" + encodeURIComponent(work.id))}>做成视频</button>}
                                                {work?.url && <>
                                                    <button type="button" className={s.cardBtn} onClick={() => setCompare(work.id)}>原图对照</button>
                                                    <select className={s.note} aria-label="标记异常" value={batch.notes?.[shownId]||''} onChange={e=>patch({notes:{...batch.notes,[shownId]:e.target.value}})}><option value="">标记异常</option>{['版型异常','颜色异常','细节异常','人物变化'].map(v=><option key={v}>{v}</option>)}</select>
                                                    {!target.lock && <button type="button" className={s.cardBtn} disabled={busy || busyTask} onClick={() => patch({ locked: { ...batch.locked, [target.id]: shownId } })}>锁定此版</button>}
                                                </>}
                                                <button type="button" className={s.cardBtn} disabled={!canAct(target)} onClick={() => act(target)}><RotateCcw size={12} />{versions.length ? "重做此项" : actionLabel(target)}</button>
                                            </div>
                                        </div>
                                    </article>;
                                }}
                            </ReviewGrid>
                        </>}
                    </div>
                </section>}
            </div>
        </div>

        <Modal open={!!comparing && allIds.includes(compare)} title="原图与出图对照" onClose={() => setCompare("")}>
            <div className={s.compare}>
                {inputs.length?inputs.map((url,i)=><figure key={i}>{url?<img src={url} alt={i?'原模特':'原商品'}/>:'原图不可用'}<figcaption>{i?'原模特':'原商品'}</figcaption></figure>):<p>暂无可用的历史输入</p>}
                <figure><img alt="生成作品" src={comparing?.url}/><figcaption>生成结果</figcaption></figure>
            </div>
        </Modal>
        {workId && <IncomingWork key={workId} candidate={incoming[workId]} active={active} book={book} batch={batch} maxRefs={settings.maxRefs} onClose={setFlow} />}
        {dialog}
    </main>;
}
