"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowUp, Frame, ImageIcon, LoaderCircle, Plus, Shirt, Video } from "lucide-react";

import { useCanvasStore } from "@/app/(user)/canvas/stores/use-canvas-store";
import { ModelPicker } from "@/components/model-picker";
import { useConfigStore } from "@/stores/use-config-store";
import { Composer } from "./composer";
import { createStudio, type MediaKind, type StudioMode } from "./store";
import { cn, useToast } from "./ui";

const MODES: { value: StudioMode; label: string; icon: typeof Frame }[] = [
    { value: "canvas", label: "智能画布", icon: Frame },
    { value: "image", label: "图像创作", icon: ImageIcon },
    { value: "video", label: "视频创作", icon: Video },
];

export default function StudioPage() {
    return <Suspense fallback={<div className="grid h-full place-items-center text-sm text-muted-foreground">正在准备创作台…</div>}><StudioHome /></Suspense>;
}

function StudioHome() {
    const router = useRouter();
    const params = useSearchParams();
    const toast = useToast();
    const projects = useCanvasStore((state) => state.projects);
    const hydrated = useCanvasStore((state) => state.hydrated);
    const createProject = useCanvasStore((state) => state.createProject);
    const config = useConfigStore((state) => state.config);
    const updateConfig = useConfigStore((state) => state.updateConfig);
    const [mode, setMode] = useState<StudioMode>(() => {
        const value = params.get("mode");
        return value === "image" || value === "video" ? value : "canvas";
    });
    const [prompt, setPrompt] = useState("");
    const [busy, setBusy] = useState(false);
    const store = useMemo(() => createStudio(), []);

    useEffect(() => {
        const value = params.get("mode");
        if (value === "image" || value === "video" || value === "canvas") return;
        const saved = window.localStorage.getItem("studio:mode");
        if (saved === "image" || saved === "video" || saved === "canvas") setMode(saved);
    }, [params]);

    const switchMode = (value: StudioMode) => {
        setMode(value);
        try { window.localStorage.setItem("studio:mode", value); } catch { /* 忽略本地存储不可用 */ }
    };

    async function createCanvas(withPrompt: boolean) {
        const text = prompt.trim();
        if (withPrompt && !text) return;
        setBusy(true);
        try {
            const id = createProject("画布 " + (projects.length + 1), withPrompt ? { pendingAgentRequest: { prompt: text, assets: [], skills: [] } } : undefined);
            router.push("/canvas/" + id);
        } catch (cause) {
            toast(cause instanceof Error ? cause.message : "新建画布失败", "error");
        } finally { setBusy(false); }
    }

    return (
        <main className="h-full overflow-y-auto bg-background text-foreground">
            <div className="mx-auto flex w-full max-w-4xl flex-col px-5 pb-16 pt-10 sm:px-8 sm:pt-14">
                <h1 className="text-center text-[26px] font-semibold tracking-tight sm:text-4xl">用无限画布开始创作</h1>
                <p className="mx-auto mt-3 max-w-xl text-center text-sm leading-6 text-muted-foreground">输入想法直接生成图片或视频，或让画布助手把故事拆成角色、场景与分镜。</p>

                <div role="tablist" aria-label="创作方式" className="mx-auto mt-6 flex items-center gap-1 rounded-full border border-foreground/10 bg-muted/50 p-1">
                    {MODES.map((item) => (
                        <button key={item.value} role="tab" aria-selected={mode === item.value} type="button" onClick={() => switchMode(item.value)}
                            className={cn("inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm transition",
                                mode === item.value ? "bg-background font-medium text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
                            <item.icon className="size-4" />{item.label}
                        </button>
                    ))}
                </div>

                <section className="mx-auto mt-4 w-full max-w-2xl">
                    {mode === "canvas" ? (
                        <div className="rounded-3xl border border-foreground/10 bg-background p-4 shadow-sm">
                            <textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} rows={5} aria-label="描述你想完成的作品"
                                placeholder="输入故事想法、粘贴小说或剧本，让助手帮你把角色、场景、分镜一次搭好…"
                                className="block w-full resize-none bg-transparent px-1 text-[15px] leading-7 outline-none placeholder:text-muted-foreground/70" />
                            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                                <div className="min-w-0 max-w-full basis-56">
                                    <ModelPicker config={config} value={config.textModel} channelId={config.textChannelId} capability="text" hideChannelName placeholder="选择文本模型"
                                        onChange={(model, channelId) => { updateConfig("textModel", model); if (channelId) updateConfig("textChannelId", channelId); }} fullWidth />
                                </div>
                                <div className="ml-auto flex items-center gap-2">
                                    <button type="button" disabled={busy} onClick={() => void createCanvas(false)}
                                        className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-sm text-muted-foreground transition hover:text-foreground disabled:opacity-50">
                                        <Plus className="size-4" />空白画布
                                    </button>
                                    <button type="button" aria-label="开始创作" title="开始创作" disabled={!prompt.trim() || busy} onClick={() => void createCanvas(true)}
                                        className="grid size-10 place-items-center rounded-full bg-foreground text-background transition hover:opacity-85 disabled:bg-muted disabled:text-muted-foreground">
                                        {busy ? <LoaderCircle className="size-5 animate-spin" /> : <ArrowUp className="size-5" />}
                                    </button>
                                </div>
                            </div>
                        </div>
                    ) : (
                        <Composer kind={mode as MediaKind} store={store} autoFocus />
                    )}
                </section>

                <Link href="/studio/ecommerce" className="mx-auto mt-4 flex w-full max-w-2xl items-center gap-3 rounded-2xl border border-foreground/10 px-4 py-3 transition hover:border-foreground/25 hover:bg-muted/40">
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-muted"><Shirt className="size-4" /></span>
                    <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium">电商生图</span>
                        <span className="block truncate text-xs text-muted-foreground">衣服白底图 + 模特图 + 背景，直接出这件衣服的模特图</span>
                    </span>
                    <ArrowUp className="size-4 shrink-0 rotate-90 text-muted-foreground" />
                </Link>

                <section className="mx-auto mt-10 w-full max-w-4xl">
                    <div className="mb-3 flex items-center justify-between">
                        <h2 className="text-sm font-medium">最近画布<span className="ml-2 text-xs font-normal text-muted-foreground">{projects.length}</span></h2>
                        <Link href="/canvas" className="text-xs text-muted-foreground transition hover:text-foreground">查看全部</Link>
                    </div>
                    {!hydrated ? <div className="grid min-h-24 place-items-center text-sm text-muted-foreground"><LoaderCircle className="mr-2 size-4 animate-spin" />正在读取画布…</div> : (
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            <button type="button" onClick={() => void createCanvas(false)}
                                className="flex min-h-24 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-foreground/20 text-sm text-muted-foreground transition hover:border-foreground/40 hover:text-foreground">
                                <Plus className="size-5" />新建画布
                            </button>
                            {projects.slice(0, 5).map((project) => (
                                <button key={project.id} type="button" onClick={() => router.push("/canvas/" + project.id)}
                                    className="flex min-h-24 flex-col justify-between rounded-2xl border border-foreground/10 bg-card/40 p-4 text-left transition hover:border-foreground/25">
                                    <span className="line-clamp-2 text-sm font-medium">{project.title}</span>
                                    <span className="text-xs text-muted-foreground">{project.nodes.length} 个节点 · {new Date(project.updatedAt).toLocaleDateString()}</span>
                                </button>
                            ))}
                        </div>
                    )}
                </section>
            </div>
        </main>
    );
}
