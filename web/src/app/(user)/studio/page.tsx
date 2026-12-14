"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { App, Button, Drawer, Input, Segmented, Tooltip } from "antd";
import { ArrowRight, Frame, History, ImageIcon, LoaderCircle, Plus, Sparkles, Video } from "lucide-react";

import { ImageWorkbench } from "@/app/(user)/image/page";
import { VideoWorkbench } from "@/app/(user)/video/video-workbench";
import { useCanvasStore } from "@/app/(user)/canvas/stores/use-canvas-store";
import { useAssetStore } from "@/stores/use-asset-store";
import { LegacyImport } from "./legacy-import";
import { StudioContext, createStudio, type MediaKind, type StudioDraft, type StudioMode } from "./store";
import { StudioWorks } from "./works";

const MODES: { value: StudioMode; label: string; icon: typeof ImageIcon; hint: string }[] = [
    { value: "image", label: "图像创作", icon: ImageIcon, hint: "描述画面，生成图片后可直接编辑、转视频或放进画布" },
    { value: "video", label: "视频创作", icon: Video, hint: "文生视频、图生视频，支持首尾帧与参考素材" },
    { value: "canvas", label: "智能画布", icon: Frame, hint: "把文本、图片和视频串成一条创作流程" },
];

function readDraft(mode: StudioMode, params: URLSearchParams): StudioDraft | undefined {
    if (mode === "canvas") return undefined;
    const image = params.get("image");
    return {
        prompt: params.get("prompt") || "",
        retryId: params.get("retry") || undefined,
        reuseId: params.get("reuse") || undefined,
        mask: params.get("mask") === "1",
        image: image ? { url: image, storageKey: params.get("storageKey") || undefined } : undefined,
    };
}

export default function StudioPage() {
    return <Suspense fallback={<div className="grid h-full place-items-center text-sm text-stone-500">正在准备创作中心…</div>}><StudioHome /></Suspense>;
}

function StudioHome() {
    const router = useRouter();
    const params = useSearchParams();
    const { message } = App.useApp();
    const projects = useCanvasStore((state) => state.projects);
    const hydrated = useCanvasStore((state) => state.hydrated);
    const createProject = useCanvasStore((state) => state.createProject);
    const addAsset = useAssetStore((state) => state.addAsset);
    const [mode, setMode] = useState<StudioMode>(() => {
        const value = params.get("mode");
        return value === "video" || value === "canvas" ? value : "image";
    });
    const [prompt, setPrompt] = useState("");
    const [legacyOpen, setLegacyOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const store = useMemo(() => {
        const draft = readDraft(mode, params);
        return createStudio(draft && mode !== "canvas" ? { kind: mode, value: draft } : undefined);
    }, [mode, params]);
    const submitRef = useRef(false);

    // 记住上次使用的模式，符合中转用户“先试模型”的习惯。
    useEffect(() => {
        if (submitRef.current) return;
        const saved = window.localStorage.getItem("studio:mode");
        if (!params.get("mode") && (saved === "image" || saved === "video" || saved === "canvas")) setMode(saved);
    }, [params]);
    const switchMode = (value: StudioMode) => {
        setMode(value);
        try { window.localStorage.setItem("studio:mode", value); } catch { /* 本地存储不可用时忽略 */ }
    };

    const createCanvas = async (withPrompt: boolean) => {
        const text = prompt.trim();
        if (withPrompt && !text) return;
        setBusy(true);
        try {
            const id = createProject("无限画布 " + (projects.length + 1), withPrompt
                ? { pendingAgentRequest: { prompt: text, assets: [], skills: [] } }
                : undefined);
            submitRef.current = true;
            router.push("/canvas/" + id);
        } catch (error) {
            message.error(error instanceof Error ? error.message : "新建画布失败");
        } finally {
            setBusy(false);
        }
    };

    const current = MODES.find((item) => item.value === mode) ?? MODES[0];
    return (
        <main className="h-full overflow-y-auto bg-stone-50 text-stone-900 dark:bg-stone-950 dark:text-stone-100">
            <div className="mx-auto w-full max-w-[1120px] px-4 pb-16 pt-8 sm:px-6">
                <header className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                        <h1 className="text-2xl font-semibold tracking-tight sm:text-[28px]">AI 创作中心</h1>
                        <p className="mt-1.5 text-sm text-stone-500 dark:text-stone-400">选一个模式开始，作品会自动保存到你的账号。</p>
                    </div>
                    <div className="flex items-center gap-1">
                        <Button type="text" size="small" icon={<History className="size-4" />} onClick={() => setLegacyOpen(true)}>导入旧版作品</Button>
                        <Button type="text" size="small" icon={<ArrowRight className="size-4" />} href="/studio/works">作品库</Button>
                    </div>
                </header>

                <div className="mt-6 flex justify-center">
                    <Segmented size="large" value={mode} onChange={(value) => switchMode(value as StudioMode)}
                        options={MODES.map((item) => ({ value: item.value, label: <span className="inline-flex items-center gap-2 px-1"><item.icon className="size-4" />{item.label}</span> }))} />
                </div>
                <p className="mt-2 text-center text-xs text-stone-500 dark:text-stone-400">{current.hint}</p>

                <section className="mt-5">
                    {mode === "canvas" ? (
                        <div className="mx-auto w-full max-w-[860px] rounded-3xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-white/5">
                            <Input.TextArea value={prompt} onChange={(event) => setPrompt(event.target.value)} autoSize={{ minRows: 3, maxRows: 8 }}
                                placeholder="描述你想完成的创作，例如“做一组夏日饮品海报，竖版，明亮色调”，画布助手会帮你拆解并落到节点上" className="!border-0 !bg-transparent !shadow-none" />
                            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs text-stone-500">也可以先建一张空白画布，自己拖节点。</span>
                                <div className="flex items-center gap-2">
                                    <Button icon={<Plus className="size-4" />} loading={busy} onClick={() => void createCanvas(false)}>新建画布</Button>
                                    <Button type="primary" icon={<Sparkles className="size-4" />} disabled={!prompt.trim()} loading={busy} onClick={() => void createCanvas(true)}>开始创作</Button>
                                </div>
                            </div>
                        </div>
                    ) : (
                        <StudioContext.Provider value={store}>
                            {mode === "image" ? <ImageWorkbench studio /> : <VideoWorkbench studio />}
                        </StudioContext.Provider>
                    )}
                </section>

                <section className="mt-10 space-y-3">
                    <div className="flex items-center justify-between">
                        <h2 className="text-base font-medium">最近作品</h2>
                        <Button type="link" size="small" href="/studio/works">查看全部</Button>
                    </div>
                    <StudioWorks compact />
                </section>

                <section className="mt-10 space-y-3">
                    <div className="flex items-center justify-between">
                        <h2 className="text-base font-medium">最近画布</h2>
                        <Button type="link" size="small" href="/canvas">全部画布</Button>
                    </div>
                    {!hydrated ? <div className="flex min-h-24 items-center justify-center text-sm text-stone-500"><LoaderCircle className="mr-2 size-4 animate-spin" />正在加载画布…</div> : (
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                            <button type="button" onClick={() => void createCanvas(false)} className="flex min-h-24 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-stone-300 text-sm text-stone-500 transition hover:border-stone-400 hover:text-stone-900 dark:border-stone-700 dark:hover:text-stone-100">
                                <Plus className="size-5" />新建画布
                            </button>
                            {projects.slice(0, 7).map((project) => (
                                <button key={project.id} type="button" onClick={() => router.push("/canvas/" + project.id)} className="flex min-h-24 flex-col justify-between rounded-2xl border border-stone-200 bg-white p-3 text-left transition hover:border-stone-300 dark:border-stone-800 dark:bg-white/5">
                                    <span className="line-clamp-2 text-sm font-medium">{project.title}</span>
                                    <span className="text-xs text-stone-400">{project.nodes.length} 个节点 · {new Date(project.updatedAt).toLocaleDateString()}</span>
                                </button>
                            ))}
                        </div>
                    )}
                </section>
            </div>

            <Drawer title="导入旧版图像工场作品" open={legacyOpen} onClose={() => setLegacyOpen(false)} size={520}>
                <p className="mb-3 text-xs text-stone-500">旧版作品的原图保存在浏览器里，需要你在旧版「设置 → 数据管理」中取消勾选「包含配置」，只导出任务和图片，再选择同一批 ZIP。原数据不会被删除。</p>
                <LegacyImport onImport={async (items) => {
                    for (const item of items) {
                        addAsset({ kind: "image", title: item.prompt.slice(0, 32) || "旧版作品", coverUrl: item.url, tags: item.favorite ? ["收藏"] : [], source: "legacy-image-playground",
                            data: { dataUrl: item.url, width: 0, height: 0, bytes: 0, mimeType: "image/png" } });
                    }
                    message.success("已导入 " + items.length + " 件旧版作品");
                }} />
            </Drawer>
        </main>
    );
}
