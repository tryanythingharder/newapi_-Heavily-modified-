import Link from "next/link";
import { ArrowUpRight, ChevronLeft, ChevronRight, Download, Expand, Frame, Images, ImagePlus, Play, RefreshCw, Shirt, Shuffle, Video, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { withBasePath } from "@/lib/base-path";
import { useCreateMediaProject } from "@/app/(user)/canvas/use-create-media-project";
import { canResave, manageTask, useStudioTasks } from "@/stores/studio-tasks";
import type { StudioTask } from "@/stores/studio-types";
import type { MediaKind } from "./store";
import { preferredPreview, type Ref } from "./draft-media";
import { batchSlots, type CreationBatch } from "./creation-batch";
import type { LibraryItem } from "./works-library";
import { useToast } from "./ui";
import s from "./workbench.module.css";

// 示例只提供可编辑的文字，不作为作品、参考图或待提交项。
const examples = {
    image: [
        ["look", "日光街拍", "时尚人像", "晴朗午后，模特穿明黄色运动套装站在户外球场，低机位仰拍，天空青蓝，阳光勾勒清晰的衣褶与投影，时尚杂志大片。"],
        ["studio", "黑与柠黄", "静物棚拍", "黑色头戴式耳机置于明亮的柠黄色背景，正上方俯拍，柔和投影，突出皮革和哑光金属的质感，极简商业摄影。"],
        ["lake", "翡翠湖畔", "旅行摄影", "阿尔卑斯山下的翡翠色湖泊，木船划过水面，岸边松林和远处的石灰岩峭壁层层展开，通透的夏日光线，广角旅行摄影。"],
        ["tide", "潮汐来信", "海岸风光", "清晨的海岸，阳光透过浅杏色云层，青蓝色浪花涌向细沙，低角度构图，沙滩上留下金色的倒影。"],
        ["night", "星河之下", "夜景长曝", "雪峰上方横贯夜空的银河，蓝紫色暮光留在山脊，前景深暗，细腻的星点，广角长曝光摄影。"],
    ],
    video: [
        ["road", "穿越峡谷", "低空推进", "镜头贴近公路中线平稳向前推进，红色岩壁从两侧向后掠过，远山始终位于画面中心，傍晚柔光，保持一镜到底。"],
        ["tide", "海浪漫过沙滩", "固定镜头", "固定低机位对着沙滩，海浪随晨光涌上岸，白色泡沫在前景慢慢消散，再随海水退回。"],
        ["lake", "跟随一叶舟", "横向跟拍", "沿湖面从左到右缓慢跟拍木船，船桨泛起细小涟漪，远处松林与群山产生自然视差。"],
        ["dawn", "光越山脊", "延时摄影", "从远处静看群山，太阳从山脊后方渐渐升起，橙红晨光向林海铺开，云层加速流动，延时摄影。"],
    ],
};
const statuses = { queued: "待提交", submitting: "正在提交", running: "生成中", success: "已完成", failed: "生成失败", uncertain: "待核实", paused: "查询暂停", unsaved: "待保存", stopped: "已停止" };

type Props = {
    mode: MediaKind; works: LibraryItem[]; namespace?: string; batches?: CreationBatch[]; loadError?: boolean;
    imageDownload: { download: (items: LibraryItem[]) => void; busy: boolean };
    firstFrame?: Ref; firstFrameAt?: number; refresh: () => void; insert: (text: string) => void;
    reuse: (item: LibraryItem) => void; toVideo: (item: LibraryItem) => void; reference?: (item: LibraryItem) => void;
};
type Slide = { url: string; name: string; example?: string; work?: LibraryItem };
const photo = (key: string) => withBasePath("/studio/" + key + ".webp");
const openTasks = () => useStudioTasks.setState({ open: true });
const workSlide = (work: LibraryItem): Slide => ({ work, name: work.prompt || "生成图片", url: work.url });

function PendingSlot({ task, index, refresh, loadError }: { task?: StudioTask; index: number; refresh: () => void; loadError?: boolean }) {
    const status = task?.status;
    const save = task && canResave(task);
    const query = task?.remoteId && !save && ["paused", "uncertain", "unsaved"].includes(task.status);
    const retry = status === "failed" || status === "stopped";
    return <div className={s.pending}>
        <strong role="status">第 {index + 1} 项 · {!status ? "请查看任务列表" : status === "success" ? !task?.workId || loadError ? "原件暂不可用" : "正在读取原件…" : statuses[status]}
            {status === "running" && typeof task?.progress === "number" && Number.isFinite(task.progress) ? " · " + task.progress + "%" : ""}</strong>
        {task?.error && <p>{task.error}</p>}
        {status === "uncertain" && <p>请先核对主站用量或任务记录，不会自动重发。</p>}
        {save && <button onClick={() => void manageTask(task, "save")}>保存原结果</button>}
        {query && <button onClick={() => void manageTask(task, "query")}>继续查询原任务</button>}
        {status === "success" && <button onClick={refresh}>重新读取</button>}
        {retry && task?.input && <button onClick={() => void manageTask(task, "retry")}>{status === "failed" ? "失败后重试" : "停止后重提"} · 重新确认费用</button>}
        <button onClick={openTasks}>查看任务</button>
    </div>;
}

export function PreviewStage({ mode, works, namespace = "", batches = [], loadError, imageDownload, firstFrame, firstFrameAt, refresh, insert, reuse, toVideo, reference }: Props) {
    const toast = useToast();
    const createProject = useCreateMediaProject();
    const tasks = useStudioTasks(state => state.tasks);
    const active = tasks.filter(t => t.accountKey === namespace && t.kind === mode && t.input?.source === "studio" && !["success", "stopped", "failed"].includes(t.status));
    const [selection, select] = useState<string>();
    const [offset, setOffset] = useState(0);
    const [zoom, setZoom] = useState<{ slides: Slide[]; index: number }>();
    const [broken, setBroken] = useState<string[]>([]);
    const [importing, setImporting] = useState(false);
    const opener = useRef<HTMLElement | null>(null);
    const dialog = useRef<HTMLDialogElement>(null);
    const video = mode === "video";
    const presets = examples[mode];
    const frameUrl = firstFrame?.dataUrl || firstFrame?.url;
    const [openedAt] = useState(() => Date.now());
    const initial = preferredPreview(works[0], frameUrl ? firstFrameAt ?? openedAt : undefined);
    const newest = batches[0]?.id;
    const [accepted, setAccepted] = useState(newest);
    const [pinned, setPinned] = useState<string>();
    const fallback = newest || initial;
    useEffect(() => {
        if (newest !== accepted) { setAccepted(newest); select(undefined); setPinned(undefined); }
    }, [accepted, newest]);
    useEffect(() => {
        const editing = (event: FocusEvent) => {
            if ((event.target as HTMLElement)?.tagName === "TEXTAREA") setPinned(fallback);
        };
        document.addEventListener("focusin", editing);
        return () => document.removeEventListener("focusin", editing);
    }, [fallback]);
    const selected = selection ?? pinned ?? fallback;
    const batch = batches.find(b => b.id === selected);
    const slots = batch ? batchSlots(batch, tasks, namespace) : [];
    const work = works.find(w => w.id === selected);
    const showingFrame = selected === "frame" && !!frameUrl;
    const showExamples = !batch && !work && !showingFrame;
    const useLabel = video ? "使用运镜描述" : "使用提示词";
    const showPicker = !!(frameUrl || batches.length || works.length);
    const visibleWorks = slots.map(task => task?.status === "success" && task.workId ? works.find(w => w.id === task.workId) : undefined);
    const slide = zoom?.slides[zoom.index];
    function open(slides: Slide[], index: number, origin: HTMLElement) {
        if (!slides[index]) return;
        opener.current = origin;
        select(selected);
        setZoom({ slides, index });
        dialog.current?.showModal();
    }
    function step(delta: number) {
        setZoom(prev => prev && ({ ...prev, index: (prev.index + delta + prev.slides.length) % prev.slides.length }));
    }
    function close() {
        dialog.current?.close();
        setZoom(undefined);
        opener.current?.focus({ preventScroll: true });
    }
    function download(image: LibraryItem) {
        return <button disabled={imageDownload.busy || broken.includes(image.id)} onClick={() => { if (zoom) close(); imageDownload.download([image]); }}>
            <Download size={15}/>{imageDownload.busy ? "下载中…" : "下载原图"}</button>;
    }
    function tools(item: LibraryItem) {
        const failed = broken.includes(item.id);
        return <div className={s.resultTools}>
            {item.kind === "image" ? download(item) : !failed && <a href={item.url} download="视频作品.mp4"><Download size={15}/>下载视频</a>}
            <button onClick={() => reuse(item)}><ArrowUpRight size={15}/>复用提示词与参数</button>
            {item.kind === "image" && <>
                {reference && <button disabled={failed} onClick={() => reference(item)}><ImagePlus size={15}/>用作参考</button>}
                <button disabled={failed} onClick={() => toVideo(item)}><Video size={15}/>做成视频</button>
                {!failed && <Link href={"/studio/ecommerce?workId=" + encodeURIComponent(item.id)}><Shirt size={15}/>做电商套图</Link>}
            </>}
            <button disabled={failed || importing} onClick={() => {
                setImporting(true);
                void createProject(item).catch(cause => toast(cause instanceof Error ? cause.message : "带入画布失败", "error")).finally(() => setImporting(false));
            }}><Frame size={15}/>{importing ? "转入中…" : "去本机画布"}</button>
        </div>;
    }
    function result(item: LibraryItem, group: LibraryItem[]) {
        const mark = () => setBroken(old => old.includes(item.id) ? old : [...old, item.id]);
        return <div className={s.resultItem} key={item.id}>
            <div className={s.screen}>
                {broken.includes(item.id) ? <p>媒体已失效，请重新读取</p> : item.kind === "video" ? <video src={item.url} controls playsInline preload="metadata" onError={mark}/> :
                    <button aria-label="放大预览" onClick={e => open(group.map(workSlide), group.indexOf(item), e.currentTarget)}>
                        <img src={item.url} alt={item.prompt || "生成图片"} onError={mark}/><Expand size={16}/>
                    </button>}
            </div>{tools(item)}
        </div>;
    }
    return <section className={s.stage} aria-label="结果与最近作品">
        <header className={s.galleryHead}>
            {showPicker ? <div className={s.views} role="group" aria-label="预览内容">
                {newest && <button aria-pressed={!!batch} onClick={() => select(newest)}>本次创作</button>}
                {frameUrl && <button aria-pressed={showingFrame} onClick={() => select("frame")}>首帧预览 · 输入素材</button>}
                {!!works.length && <button aria-pressed={!!work} onClick={() => select(works[0].id)}>最近作品</button>}
                <button aria-pressed={showExamples} onClick={() => select("examples")}>{video ? "镜头示例" : "灵感示例"}</button>
            </div> : <h2>{video ? "运镜灵感" : "创作灵感"}</h2>}
            <div className={s.galleryActions}>
                {showExamples && <button onClick={() => setOffset(n => (n + 1) % presets.length)}><Shuffle size={15}/>换一组</button>}
                {showPicker && <button aria-label="刷新结果" title="刷新结果" onClick={() => { setBroken([]); refresh(); }}><RefreshCw size={15}/></button>}
                {works.length > 0 && <Link href="/studio/works"><Images size={15}/>全部作品</Link>}
            </div>
        </header>
        {loadError && <p role="status" className={s.warning}>部分作品读取失败。<button onClick={refresh}>重新读取</button></p>}
        {!batch && !!active.length && <button className={s.task} onClick={openTasks}>{active.length} 项任务 · {statuses[active[0].status]} · 查看进度 →</button>}
        {showExamples ? <>
            {video && <p className={s.staticNote}>静态画面示例，试一试只会追加运镜描述。</p>}
            <div className={s.cards}>{[0, 1, 2, 3].map(delta => {
                const index = (offset + delta) % presets.length;
                const [key, title, type, text] = presets[index];
                return <article key={key} className={s.card}>
                    <button className={s.cover} aria-label={"放大预览 · " + title} onClick={e => open(presets.map(([k,name,,example]) => ({ name, example, url: photo(k) })), index, e.currentTarget)}>
                        <img src={photo(key)} data-photo={key} alt={title} decoding="async"/><span>{type}</span>
                    </button>
                    <div className={s.caption}><h3>{title}</h3><button onClick={() => insert(text)} aria-label={useLabel + " · " + title}>试一试<ArrowUpRight size={15}/></button></div>
                </article>;
            })}</div>
        </> : batch ? <>
            <div className={s.batchHead}>
                {batches.length > 1 && <select aria-label="切换创作批次" value={batch.id} onChange={e => select(e.target.value)}>{batches.map((b,i) => <option value={b.id} key={b.id}>第 {batches.length-i} 批 · {b.attempts.length} 项</option>)}</select>}
                <span>{slots.find(t => t?.input)?.input?.prompt || "当前创作"}</span>
                <button onClick={openTasks}>已完成 {slots.filter(t => t?.status === "success").length}/{slots.length} · 查看任务</button>
            </div>
            <div className={s.results} data-count={slots.length}>{batch.attempts.map((id,i) => {
                const item = visibleWorks[i];
                return item ? result(item, visibleWorks.filter((w): w is LibraryItem => !!w)) : <PendingSlot key={id} task={slots[i]} index={i} refresh={refresh} loadError={loadError}/>;
            })}</div>
        </> : <>
            {showingFrame && frameUrl && <div className={s.screen}><button aria-label="放大首帧" onClick={e => open([{ name: "当前视频首帧", url: frameUrl }], 0, e.currentTarget)}>
                <img src={frameUrl} alt="当前视频首帧"/><Expand size={16}/></button></div>}
            {work && <>
                <div className={s.results} data-count={1}>{result(work, works)}</div>
                {works.length > 1 && <div className={s.strip} aria-label="最近作品">{works.map((item,i) => <button key={item.id} aria-label={item.prompt || "作品 " + (i+1)} title={item.prompt} aria-pressed={item.id === work.id} onClick={() => select(item.id)}>
                    {video ? <><Play size={14}/> {i+1}</> : <img src={item.url} alt=""/>}</button>)}</div>}
            </>}
        </>}
        <dialog ref={dialog} aria-label="大图预览" className={s.viewer} onCancel={e => { e.preventDefault(); close(); }} onClick={e => { if (e.target === e.currentTarget) close(); }}
            onKeyDown={e => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); step(e.key === "ArrowLeft" ? -1 : 1); } }}>
            {zoom && slide && <div><button className={s.close} aria-label="关闭大图" onClick={close}><X size={20}/></button>
                <img src={slide.url} alt={slide.name}/>
                <div className={s.dialogBar}>
                    {zoom.slides.length > 1 && <button aria-label="上一个" onClick={() => step(-1)}><ChevronLeft/></button>}
                    <strong aria-live="polite">{slide.name}</strong>
                    {zoom.slides.length > 1 && <button aria-label="下一个" onClick={() => step(1)}><ChevronRight/></button>}
                    {slide.work && download(slide.work)}
                    {slide.example && <button onClick={() => { close(); insert(slide.example!); }}>{useLabel}</button>}
                </div>{slide.example && <p>{slide.example}</p>}
            </div>}
        </dialog>
    </section>;
}
