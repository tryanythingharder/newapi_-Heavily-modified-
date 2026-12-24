"use client";

import localforage from "localforage";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { resolveImageUrl, uploadImage } from "@/services/image-storage";
import { useAssetStore } from "@/stores/use-asset-store";
import { selectableChannelModels, useConfigStore } from "@/stores/use-config-store";
import { useDraftStorage } from "./use-draft-storage";
import { emptyDraft, type Draft, type Ref } from "./draft-media";
import { checkImages, compatibleParams, formatProblem, imageProposal, maxBytes, mediaProblem, reusableSettings, roleName, tooLarge } from "./creation-draft";
import { studioCapabilities } from "./capabilities";
import { assetReference, workReference } from "./media-picker";
import { rememberMode, takeTransfer } from "./studio-session";
import { readWorkRecord, resolveWork, type LibraryItem } from "./works-library";
import { useToast } from "./ui";
import type { MediaKind } from "./store";
import type { Scope } from "./use-studio-scope";

const driver = localforage.createInstance({ name: "infinite-canvas", storeName: "studio_drafts" });
type Action = { label: string; run: () => void };
export type Choice = { title: string; detail: string; actions: Action[] };
const modelFor = (kind: MediaKind) => {
    const { config } = useConfigStore.getState();
    return kind === "video" ? config.videoModel : config.imageModel || config.model;
};
const channelFor = (kind: MediaKind) => useConfigStore.getState().config[kind === "video" ? "videoChannelId" : "imageChannelId"];
const roleLabel = (role: string) => roleName[role] || "图片";
const append = (before: string, text: string) => before ? before + "\n" + text : text;

export function useCreationEditor(scope: Scope, mode: MediaKind) {
    const { active, session } = scope;
    const toast = useToast();
    const params = useSearchParams();
    const { drafts, setDrafts, issue, editable } = useDraftStorage("drafts:" + session.namespace, active, toast, driver);
    const [notice, setNotice] = useState("");
    const [choice, setChoice] = useState<Choice>();
    const [undo, setUndo] = useState<Partial<Record<MediaKind, Draft>>>({});
    const [reading, setReading] = useState(false);
    const prompt = useRef<HTMLTextAreaElement>(null);
    const mounted = useRef(false);
    const latest = useRef({ mode, drafts });
    latest.current = { mode, drafts };
    const live = () => mounted.current && active();
    const draft = drafts[mode];
    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);
    useEffect(() => { setChoice(undefined); rememberMode(scope, mode); }, [scope, mode]);
    function focus() {
        requestAnimationFrame(() => {
            if (!live()) return;
            const field = prompt.current;
            field?.focus({ preventScroll: true });
            field?.setSelectionRange(field.value.length, field.value.length);
            field?.scrollIntoView({ block: "nearest" });
        });
    }
    function switchMode(next: MediaKind) {
        if (!live() || next === latest.current.mode) return;
        setNotice("");
        rememberMode(scope, next);
        window.history.pushState(null, "", "?mode=" + next);
    }
    function update(change: Partial<Draft>) {
        if (!editable || !live()) return;
        setDrafts(all => ({ ...all, [mode]: { ...all[mode], ...change } }));
        setUndo(all => ({ ...all, [mode]: undefined }));
        setNotice("");
    }
    function apply(kind: MediaKind, next: Draft, message: string) {
        if (!editable || !live()) return;
        const before = latest.current.drafts[kind];
        setUndo(all => ({ ...all, [kind]: before }));
        setDrafts(all => ({ ...all, [kind]: next }));
        switchMode(kind);
        setNotice(message);
        focus();
    }
    function unchanged(kind: MediaKind, before: Draft, model: string, channel: string) {
        if (!live()) return false;
        if (latest.current.drafts[kind] === before && modelFor(kind) === model && channelFor(kind) === channel) return true;
        setNotice("草稿、模型或令牌已变化，请重新选择。");
        return false;
    }
    function insert(text: string) {
        if (!text.trim() || latest.current.mode !== mode) return;
        const current = latest.current.drafts[mode];
        apply(mode, { ...current, prompt: append(current.prompt, text) }, "已追加描述");
    }
    function reuse(work: LibraryItem) {
        const kind = work.kind;
        const before = latest.current.drafts[kind];
        const model = modelFor(kind), channel = channelFor(kind);
        const next = reusableSettings(before, work, model);
        const details = next.labels.length ? next.labels.join("、") : "没有可复用的兼容参数";
        const commit = (text: string) => {
            if (!unchanged(kind, before, model, channel)) return;
            apply(kind, { ...next.draft, prompt: text }, "已复用作品，保留当前模型、令牌和素材");
        };
        const hasPrompt = !!work.prompt?.trim();
        const conflict = before.prompt.trim() && hasPrompt && before.prompt !== work.prompt;
        const actions: Action[] = [];
        if (conflict) {
            actions.push({ label: "追加描述", run: () => commit(append(before.prompt, work.prompt)) }, { label: "替换描述", run: () => commit(work.prompt) });
            if (next.labels.length) actions.push({ label: "只用参数", run: () => commit(before.prompt) });
        } else if (hasPrompt || next.labels.length) actions.push({ label: "确认复用", run: () => commit(work.prompt || before.prompt) });
        setChoice({ title: "复用提示词与参数", detail: [work.prompt, details, "保留现有模型、令牌和参考图。未记录或不兼容的参数会跳过。"].filter(Boolean).join("\n"), actions });
    }

    function changeModel(value: string, channel?: string) {
        const prev = modelFor(mode), id = channelFor(mode);
        const { updateConfig, gateway } = useConfigStore.getState();
        if (!live() || (gateway?.embedded && channel && channel !== id) || (prev === value && (!channel || id === channel))) return;
        const next = compatibleParams(draft, mode, value);
        const warning = mediaProblem(next.draft, mode, value);
        const commit = () => {
            if (!unchanged(mode, draft, prev, id)) return;
            updateConfig(mode === "image" ? "imageModel" : "videoModel", value);
            if (channel && channel !== id) updateConfig(mode === "image" ? "imageChannelId" : "videoChannelId", channel);
            if (next.labels.length) apply(mode, next.draft, next.labels.join("、"));
        };
        if (value === prev || (!warning && !next.labels.length)) commit();
        else setChoice({ title: "切换到 " + value, detail: [...next.labels, warning, "已添加的素材会全部保留。"].filter(Boolean).join("\n"), actions: [{ label: "确认切换", run: commit }] });
    }

    function propose(kind: MediaKind, images: Ref[], role: string, index?: number, targetModel?: string) {
        const before = latest.current.drafts[kind];
        const current = modelFor(kind), channel = channelFor(kind);
        const model = targetModel || current;
        const caps = studioCapabilities(kind, model);
        const stillValid = () => unchanged(kind, before, current, channel);
        if (role === "first_frame" && !caps.firstFrame) {
            const choices: Action[] = [];
            const canReference = caps.maxRefs > 0;
            if (canReference) choices.push({ label: "用作参考", run: () => { if (stillValid()) propose(kind, images, "reference", index); } });
            choices.push({ label: "选择支持首帧的模型", run: () => {
                if (!stillValid()) return;
                const source = useConfigStore.getState().config.localChannels.find(c => c.id === channel);
                const models = source ? selectableChannelModels(source, "video").filter(m => studioCapabilities("video", m).firstFrame) : [];
                setChoice({ title: "选择支持首帧的模型", detail: models.length ? "仅列出当前渠道下可用的视频模型。" : "当前渠道暂无可用的首帧模型。请在视频模式检查令牌和模型后重新带入。",
                    actions: models.map(name => ({ label: name, run: () => { if (stillValid()) propose(kind, images, role, index, name); } })) });
            } });
            setChoice({ title: canReference ? "可作参考，不能固定第一帧" : "当前模型未确认支持首帧", detail: (model || "尚未选择视频模型") + (canReference ? " 只能参考图片内容，起始画面可能不同。" : "，尚未更改视频草稿。"), actions: choices });
            return;
        }
        const next = imageProposal(before, kind, model, images, role, index);
        if (next.error) {
            setChoice({ title: "暂时无法带入" + roleLabel(role), detail: next.error + "。原草稿已保留。", actions: [] });
            return;
        }
        if (targetModel) next.labels.unshift("视频模型改为 " + targetModel);
        const commit = () => {
            if (!stillValid()) return;
            if (targetModel) {
                const state = useConfigStore.getState();
                const source = state.config.localChannels.find(c => c.id === channel);
                if (!source || !selectableChannelModels(source, "video").includes(targetModel)) return setNotice("模型目录已变化，请重新选择。");
                state.updateConfig("videoModel", targetModel);
            }
            apply(kind, next.draft, "已设置" + roleLabel(role) + (before.prompt ? "，原描述已保留" : ""));
        };
        if (next.labels.length) setChoice({ title: "确认带入" + roleLabel(role), detail: [...next.labels, "已有描述和其他素材会保留。"].join("\n"), actions: [{ label: "确认带入", run: commit }] });
        else commit();
    }

    // Resolve persisted keys in both modes so a transfer can check the destination before switching.
    const pending = [drafts.image.refs, drafts.video.refs].some(refs => refs.some(r => !r.dataUrl && !r.url && !r.missing));
    useEffect(() => {
        if (!editable || !pending) return;
        let canceled = false;
        const current = () => !canceled && active();
        const unresolved = [...drafts.image.refs, ...drafts.video.refs].filter(r => !r.dataUrl && !r.url && !r.missing);
        void Promise.all(unresolved.map(async ref => {
            let dataUrl = "";
            try {
                if (ref.workId) {
                    const work = await resolveWork(ref.workId, session.accountKey, current);
                    if (work?.id === ref.workId && work.kind === "image") dataUrl = work.url;
                } else if (ref.storageKey) dataUrl = await resolveImageUrl(ref.storageKey);
            } catch { /* retain the slot and let the user replace it */ }
            return [ref, { ...ref, dataUrl, missing: !dataUrl }] as const;
        })).then(pairs => {
            if (!current()) return;
            const restored = new Map(pairs);
            const resolve = (old: Draft) => old.refs.some(r => restored.has(r)) ? { ...old, refs: old.refs.map(r => restored.get(r) ?? r) } : old;
            setDrafts(all => ({ image: resolve(all.image), video: resolve(all.video) }));
        });
        return () => { canceled = true; };
    }, [editable, pending, drafts.image.refs, drafts.video.refs, active, session.accountKey, setDrafts]);

    const loading = useRef(false);
    async function bring(kind: MediaKind, read: () => Promise<Ref[]>, role: string, index?: number) {
        if (!editable || !live() || loading.current) return;
        const before = latest.current.drafts[kind], start = latest.current.mode;
        const model = modelFor(kind), channel = channelFor(kind);
        loading.current = true; setReading(true);
        try {
            const images = await read();
            const checked = await checkImages(images, live);
            if (latest.current.mode !== start || !unchanged(kind, before, model, channel)) return;
            propose(kind, checked, role, index);
        } catch (cause) { if (live()) setNotice(cause instanceof Error ? cause.message : "图片读取失败，请重新选择。"); }
        finally { loading.current = false; if (live()) setReading(false); }
    }
    function addFiles(files: File[], role = "reference") {
        if (!files.length) return;
        const model = modelFor(mode);
        const caps = studioCapabilities(mode, model);
        const kept = draft.refs.filter(ref => role === "reference" || ref.role !== role);
        if (!caps.maxRefs) return setNotice("请先选择支持参考图的模型。");
        if (kept.length + files.length > caps.maxRefs || (role !== "reference" && files.length > 1)) return setNotice("超出可添加的图片数量，请减少后再试。");
        if (files.reduce((n, f) => n + f.size, 0) + kept.reduce((n, r) => n + (r.bytes || 0), 0) > maxBytes) return setNotice(tooLarge);
        for (const file of files) {
            const problem = formatProblem(file.type, model);
            if (problem) return setNotice(problem);
        }
        void bring(mode, async () => {
            const images: Ref[] = [];
            for (const file of files) {
                if (!live()) throw new Error("账号已变化");
                const stored = await uploadImage(file, { localOnly: true });
                images.push({ id: stored.storageKey, storageKey: stored.storageKey, dataUrl: stored.url, type: stored.mimeType, name: file.name, bytes: stored.bytes, role });
            }
            return images;
        }, role);
    }
    async function exact(id: string) {
        const work = await resolveWork(id, session.accountKey, live);
        if (!work || work.id !== id || !work.url || !live()) throw new Error("当前账号找不到这件作品，请从作品库重新选择。");
        return work;
    }
    function useImage(work: LibraryItem, kind: MediaKind, role: string) {
        void bring(kind, async () => [workReference(await exact(work.id))], role);
    }
    const transfer = useRef<(id: string, from: string) => Promise<void>>(async () => {});
    transfer.current = async (id, from) => {
        const item = from ? takeTransfer(scope, mode, from) : undefined;
        window.history.replaceState(null, "", "?mode=" + mode);
        if (from && !item) return setNotice("带入选择已失效，请回到来源页面重新选择。");
        try {
            if (item?.kind === "asset") {
                if (item.use === "text") {
                    const source = useAssetStore.getState().assets.find(a => a.id === item.id);
                    if (source?.kind !== "text") throw new Error("文字素材已变化，请重新选择。");
                    insert(source.data.content);
                } else await bring(mode, async () => [await assetReference(item.id, live)], item.use);
                return;
            }
            if (item?.use === "settings") {
                const record = await readWorkRecord(item.id, session.accountKey, live);
                if (!record || record.id !== item.id || record.kind !== mode) throw new Error("找不到原作品的参数，请重新选择。");
                if (live() && latest.current.mode === mode) reuse(record);
                return;
            }
            const work = await exact(item?.id || id);
            if (latest.current.mode !== mode) return;
            if (work.kind === "video") {
                if (work.kind !== mode) throw new Error("作品类型与当前模式不一致，请重新选择。");
                reuse(work);
            } else if (item?.use === "text") insert(work.prompt);
            else useImage(work, mode, item?.use ?? (mode === "video" ? "first_frame" : "reference"));
        } catch (cause) { if (live()) setNotice(cause instanceof Error ? cause.message : "请从来源页面重新选择。"); }
    };
    const workId = params.get("workId") || "", from = params.get("from") || "";
    const blocked = params.has("draftId");
    useEffect(() => {
        if (blocked || !editable || pending || (!workId && !from)) return;
        let canceled = false;
        // Defer consumption until the committed effect survives StrictMode's probe.
        queueMicrotask(() => { if (!canceled && active()) void transfer.current(workId, from); });
        return () => { canceled = true; };
    }, [workId, from, blocked, mode, editable, pending, active]);

    return { draft, editable, issue, reading: reading || pending, prompt, choice, setChoice, notice, setNotice, switchMode,
        update, insert, reuse, changeModel, addFiles, useImage,
        clear: () => apply(mode, compatibleParams(emptyDraft(mode), mode, modelFor(mode)).draft, "已清空当前草稿"),
        undo: undo[mode] ? () => { update(undo[mode]!); focus(); } : undefined,
        pick: (ref: Ref, role: string) => void bring(mode, async () => [ref], role),
        changeRole: (index: number, role: string) => propose(mode, [draft.refs[index]], role, index),
    };
}
