"use client";

import { useMemo } from "react";
import { create } from "zustand";
import { persist, type PersistStorage, type StorageValue } from "zustand/middleware";

import { localForageStorage } from "@/lib/localforage-storage";
import { accountScopedKey } from "@/lib/account-scoped-storage";
import { gatewayChannelId, gatewayModelSupports, gatewayTokenId } from "@/lib/gateway-models";
import { directAIProviderForProtocol, isWorkflowProtocol, type DirectAIProvider, type ModelChannelProtocol } from "@/lib/model-channel";
import type { WorkflowRef, WorkflowSummary } from "@/lib/workflow-channel";
import { apiGet } from "@/services/api/request";
import { fetchGatewayConfig, fetchGatewayModels, type GatewayConfig, type GatewayModel } from "@/services/api/gateway";
import type { AdminPublicSettings } from "@/services/api/admin";
import { useUserStore } from "@/stores/use-user-store";

export type LocalModelChannel = {
    id: string;
    protocol: ModelChannelProtocol;
    name: string;
    baseUrl: string;
    apiKey: string;
    models: string[];
    gatewayModels?: GatewayModel[];
    // 声明这条渠道只服务某一种能力；不填表示按模型自动判定（沿用旧行为）。
    // 每个能力各配一条渠道时，各自的地址与密钥互不影响。
    capability?: ModelCapability;
    modelCapabilities?: ModelCapabilities;
    uploadApiKey?: string;
    bridgeId?: string;
    comfyUrl?: string;
    workflowDir?: string;
    workflowSummaries?: WorkflowSummary[];
};

export type VideoMultiPromptItem = { prompt: string; duration: string };
export type VideoElementReference = { id: string; kind: "image" | "video" | "audio"; name: string; type: string; dataUrl?: string; url?: string; storageKey?: string; bytes?: number; width?: number; height?: number; durationMs?: number };
export type VideoElementItem = { name: string; description: string; references: VideoElementReference[] };

export type GatewayExecutionContext = {
    accountKey: string;
    tokenId: number;
    channelId: string;
    model: string;
};

export type AiConfig = {
    gatewayExecution?: GatewayExecutionContext;
    /** 记录每类调用令牌是自动挑选（true）还是用户手动指定（false）；缺省按自动处理。 */
    gatewayAutoChannels?: Partial<Record<ModelCapability, boolean>>;
    channelMode: "remote" | "local";
    baseUrl: string;
    apiKey: string;
    model: string;
    imageModel: string;
    videoModel: string;
    textModel: string;
    audioModel: string;
    imageWorkflowRef?: WorkflowRef;
    videoWorkflowRef?: WorkflowRef;
    audioWorkflowRef?: WorkflowRef;
    workflowSyncTouched?: boolean;
    audioVoice: string;
    audioFormat: string;
    audioSpeed: string;
    audioInstructions: string;
    grokTtsVoice: string;
    grokTtsLanguage: string;
    grokTtsFormat: string;
    grokTtsSpeed: string;
    glmTtsVoice: string;
    glmTtsFormat: string;
    glmTtsSpeed: string;
    mimoTtsVoice: string;
    mimoTtsFormat: string;
    mimoVoiceDesignPrompt: string;
    geminiTtsVoice: string;
    miniMaxTtsVoice: string;
    miniMaxTtsFormat: string;
    miniMaxTtsSpeed: string;
    videoSeconds: string;
    videoMode: string;
    videoNegativePrompt: string;
    videoMultiShot: string;
    videoShotType: string;
    videoMultiPrompt: VideoMultiPromptItem[];
    videoElementList: VideoElementItem[];
    vquality: string;
    videoGenerateAudio: string;
    videoWatermark: string;
    videoCharacterOrientation: string;
    systemPrompt: string;
    models: string[];
    imageModels: string[];
    videoModels: string[];
    textModels: string[];
    audioModels: string[];
    quality: string;
    size: string;
    videoSize: string;
    count: string;
    canvasImageCount: string;
    nodeRegenerateBehavior: "new-node" | "overwrite";
    timeout: string;
    apiMode: string;
    streamImages: string;
    streamPartialImages: string;
    responseFormatB64Json: string;
    codexCli: string;
    systemPrompts: {
        image: string;
        video: string;
        text: string;
        workflow: string;
        workflowAgent: string;
    };
    localChannels: LocalModelChannel[];
    publicChannels: Array<{ id?: string; protocol?: LocalModelChannel["protocol"]; name?: string; baseUrl?: string; models?: string[]; modelCapabilities?: ModelCapabilities; parameterTranslationModels?: string[]; workflows?: WorkflowSummary[]; weight?: number; timeout?: number; enabled?: boolean; remark?: string }>;
    syncStorageConfig: boolean;
    syncWebDAVStorageConfig: boolean;
    activeChannelId: string;
    imageChannelId: string;
    videoChannelId: string;
    textChannelId: string;
    audioChannelId: string;
};

export const CONFIG_STORE_KEY = "infinite-canvas:ai_config_store";
export type ModelCapability = "image" | "video" | "text" | "audio";
export type ModelCapabilities = Partial<Record<string, ModelCapability>>;

export const defaultConfig: AiConfig = {
    channelMode: "local",
    baseUrl: "https://relaycat.best",
    apiKey: "",
    model: "gpt-image-2",
    imageModel: "gpt-image-2",
    videoModel: "grok-imagine-video",
    textModel: "gpt-5.5",
    audioModel: "gpt-4o-mini-tts",
    audioVoice: "alloy",
    audioFormat: "mp3",
    audioSpeed: "1",
    audioInstructions: "",
    grokTtsVoice: "eve",
    grokTtsLanguage: "auto",
    grokTtsFormat: "mp3",
    grokTtsSpeed: "1",
    glmTtsVoice: "tongtong",
    glmTtsFormat: "wav",
    glmTtsSpeed: "1",
    mimoTtsVoice: "冰糖",
    mimoTtsFormat: "wav",
    mimoVoiceDesignPrompt: "",
    geminiTtsVoice: "Kore",
    miniMaxTtsVoice: "female-yujie",
    miniMaxTtsFormat: "mp3",
    miniMaxTtsSpeed: "1",
    videoSeconds: "6",
    videoMode: "std",
    videoNegativePrompt: "",
    videoMultiShot: "false",
    videoShotType: "intelligence",
    videoMultiPrompt: [{ prompt: "", duration: "1" }],
    videoElementList: [{ name: "", description: "", references: [] }],
    vquality: "720",
    videoGenerateAudio: "true",
    videoWatermark: "false",
    videoCharacterOrientation: "video",
    systemPrompt: "",
    models: [],
    imageModels: [],
    videoModels: [],
    textModels: [],
    audioModels: [],
    quality: "auto",
    size: "1:1",
    videoSize: "1280x720",
    count: "1",
    canvasImageCount: "1",
    nodeRegenerateBehavior: "new-node",
    timeout: "600",
    apiMode: "images",
    streamImages: "",
    streamPartialImages: "1",
    responseFormatB64Json: "",
    codexCli: "",
    systemPrompts: {
        image: "",
        video: "",
        text: "",
        workflow: "",
        workflowAgent: "",
    },
    localChannels: [],
    publicChannels: [],
    syncStorageConfig: false,
    syncWebDAVStorageConfig: false,
    activeChannelId: "",
    imageChannelId: "",
    videoChannelId: "",
    textChannelId: "",
    audioChannelId: "",
};

type GatewayModelCatalog = {
    status: "loading" | "ready" | "error";
    models: GatewayModel[];
    error?: string;
};

const gatewayCapabilities = ["image", "video", "text", "audio"] as const;
/** 一次身份引导最多拉取多少枚令牌的模型目录，避免令牌很多时打爆主站。 */
const GATEWAY_CATALOG_TOKEN_LIMIT = 20;
let gatewayRevision = 0;
let gatewayRefreshSequence = 0;
let configAccount = "";
let configHydrationRevision = 0;
let applyingAccountConfig = false;
const gatewayModelRequests = new Map<string, Promise<void>>();

type ConfigStore = {
    config: AiConfig;
    publicSettings: AdminPublicSettings | null;
    isPublicSettingsLoading: boolean;
    isConfigOpen: boolean;
    shouldPromptContinue: boolean;
    /** 渠道由受信网关（new-api）下发并锁定：上游地址与密钥不可由用户修改 */
    gatewayLocked: boolean;
    /** 网关内置模式配置；独立部署或未接入时为空 */
    gateway: GatewayConfig | null;
    gatewayLoading: boolean;
    gatewayError: boolean;
    gatewayCatalogs: Record<number, GatewayModelCatalog>;
    loadGatewayModels: (tokenId?: number, force?: boolean) => Promise<void>;
    updateConfig: <K extends keyof AiConfig>(key: K, value: AiConfig[K]) => void;
    loadPublicSettings: () => Promise<void>;
    isAiConfigReady: (config: AiConfig, model: string) => boolean;
    openConfigDialog: (shouldPromptContinue?: boolean) => void;
    setConfigDialogOpen: (isOpen: boolean) => void;
    clearPromptContinue: () => void;
    refreshGateway: () => Promise<void>;
    selectGatewayToken: (capability: ModelCapability, tokenId: number) => Promise<void>;
    /** 退出登录或换号时清空网关状态，避免沿用上一账号的令牌与模型 */
    resetGateway: () => void;
};

/**
 * 请求路由是否必须按内置模式处理：身份未确认（pending）时也要 fail closed，
 * 不能因为引导未完成就退回直连或画布账号代理。
 */
export function gatewayEmbeddedActive(): boolean {
    return useUserStore.getState().runtimeMode !== "standalone";
}

/** 网关是否已确认处于内置模式。只用于配置与展示解析，不用于请求路由。 */
export function gatewayConfigEmbedded(): boolean {
    return useConfigStore.getState().gateway?.embedded === true;
}

export function gatewayRelayBasePath(): string {
    const baseUrl = useConfigStore.getState().gateway?.baseUrl;
    if (!baseUrl || !baseUrl.startsWith("/") || baseUrl.startsWith("//")) throw new Error("站内创作服务尚未就绪");
    return baseUrl;
}

export function restoreGatewayExecution<T extends AiConfig>(config: T, context: GatewayExecutionContext): T {
    const user = useUserStore.getState();
    const gateway = useConfigStore.getState().gateway;
    if (user.runtimeMode !== "embedded" || !gateway?.authenticated || !user.gatewayUserId || context.accountKey !== user.accountSessionKey() || gateway.userId !== user.gatewayUserId) {
        throw new Error("账号已切换或登录已失效，请重新打开当前账号的作品");
    }
    if (gatewayTokenId(context.channelId) !== context.tokenId || !gateway.tokens.some((token) => token.id === context.tokenId)) {
        throw new Error("任务使用的令牌已不可用，请在主站检查令牌状态");
    }
    return { ...config, model: context.model, activeChannelId: context.channelId, channelMode: "local", baseUrl: gateway.baseUrl, apiKey: "", gatewayExecution: { ...context } };
}

export function captureGatewayExecution<T extends AiConfig>(config: T): T {
    if (!gatewayEmbeddedActive()) return config;
    if (config.gatewayExecution) {
        if (config.gatewayExecution.model !== config.model || config.activeChannelId && config.activeChannelId !== config.gatewayExecution.channelId) {
            throw new Error("模型与原调用令牌不匹配，请重新选择");
        }
        config = restoreGatewayExecution(config, config.gatewayExecution);
    }
    const channelId = channelIdForActiveModel(config);
    const tokenId = gatewayTokenId(channelId);
    const catalog = tokenId ? useConfigStore.getState().gatewayCatalogs[tokenId] : undefined;
    if (!tokenId || catalog?.status !== "ready" || !catalog.models.some((model) => model.id === config.model)) {
        throw new Error("请选择当前令牌下可用的模型，模型列表加载失败时请重试");
    }
    return restoreGatewayExecution(config, { accountKey: useUserStore.getState().accountSessionKey(), tokenId, channelId, model: config.model });
}

export function gatewayRelayHeaders(config: AiConfig, contentType?: string): Record<string, string> {
    const execution = (config.gatewayExecution ? restoreGatewayExecution(config, config.gatewayExecution) : captureGatewayExecution(config)).gatewayExecution;
    if (!execution) throw new Error("站内调用配置尚未就绪");
    return {
        "X-Canvas-Token-Id": String(execution.tokenId),
        ...(contentType ? { "Content-Type": contentType } : {}),
    };
}

function resolveEffectiveConfig(config: AiConfig, modelChannel: AdminPublicSettings["modelChannel"] | null, canUseRemoteChannel: boolean) {
    // 网关锁定渠道时上游与密钥由 new-api 下发，不再看站点是否允许自定义渠道
    const gatewayLocked = useConfigStore.getState().gateway?.locked ?? useConfigStore.getState().gatewayLocked;
    const channelMode = gatewayLocked ? "local" : canUseRemoteChannel ? (modelChannel?.allowCustomChannel ? config.channelMode : "remote") : "local";
    if (channelMode === "local" || !modelChannel) {
        const localChannels = normalizeLocalChannels(config);
        const modelChannels = localChannels.filter((channel) => !isWorkflowProtocol(channel.protocol));
        return {
            ...config,
            channelMode,
            localChannels,
            models: normalizeModelList(modelChannels.flatMap((channel) => channel.models)),
            publicChannels: modelChannel?.channels || [],
        };
    }
    const models = modelChannel.availableModels;
    const textModels = filterChannelModelsByCapability(modelChannel.channels, "text", models);
    const imageModels = filterChannelModelsByCapability(modelChannel.channels, "image", models);
    const videoModels = filterChannelModelsByCapability(modelChannel.channels, "video", models);
    const audioModels = filterChannelModelsByCapability(modelChannel.channels, "audio", models);
    const fallbackTextModel = validDefault(modelChannel.defaultTextModel, textModels) || preferredModel(textModels, isTextModelName) || textModels[0] || "";
    const fallbackModel = validDefault(modelChannel.defaultModel, textModels) || fallbackTextModel;
    const fallbackImageModel = validDefault(modelChannel.defaultImageModel, imageModels) || preferredModel(imageModels, isImageModelName) || imageModels[0] || "";
    const fallbackVideoModel = validDefault(modelChannel.defaultVideoModel, videoModels) || preferredModel(videoModels, isVideoModelName) || videoModels[0] || "";
    const fallbackAudioModel = preferredModel(audioModels, isAudioModelName) || audioModels[0] || "";
    return {
        ...config,
        channelMode,
        models,
        imageModels,
        videoModels,
        textModels,
        audioModels,
        model: textModels.includes(config.model) ? config.model : fallbackModel,
        imageModel: imageModels.includes(config.imageModel) ? config.imageModel : fallbackImageModel,
        videoModel: videoModels.includes(config.videoModel) ? config.videoModel : fallbackVideoModel,
        textModel: textModels.includes(config.textModel) ? config.textModel : fallbackTextModel || fallbackModel,
        audioModel: audioModels.includes(config.audioModel) ? config.audioModel : fallbackAudioModel,
        systemPrompt: modelChannel.systemPrompt,
        publicChannels: modelChannel.channels || [],
    };
}

function validDefault(model: string, models: string[]) {
    return models.includes(model) ? model : "";
}

function preferredModel(models: string[], predicate: (model: string) => boolean) {
    return models.find(predicate) || "";
}

function isVideoModelName(model: string) {
    const value = model.toLowerCase();
    return (
        value === "wan2.2animate-v4-motion_retargeting" ||
        value.includes("video") ||
        value.includes("seedance") ||
        value.includes("sora") ||
        value.includes("veo") ||
        value.includes("kling") ||
        value.includes("hailuo") ||
        value.includes("minimax-h3") ||
        value.includes("skyreels") ||
        value.includes("happyhorse") ||
        value.includes("runway") ||
        value.includes("aleph") ||
        value.includes("vidu") ||
        value.includes("pixverse") ||
        value.includes("omni-flash") ||
        value.includes("gemini-omni-video") ||
        value.includes("veo3.1") ||
        value.includes("veo-3.1") ||
        value.includes("infinitalk") ||
        value.includes("wan2-5") ||
        value.includes("wan2.5") ||
        value.includes("wan2-6") ||
        value.includes("wan2.6") ||
        value.includes("wan2-7") ||
        value.includes("wan2.7") ||
        value.includes("wan2-7-r2v") ||
        value.includes("wan2.7-r2v") ||
        value.includes("wan2-7-videoedit") ||
        value.includes("wan2.7-videoedit") ||
        value.includes("wan/2-5") ||
        value.includes("wan/2-6") ||
        value.includes("wan/2-7-text-to-video") ||
        value.includes("wan/2-7-image-to-video") ||
        value.includes("wan/2-7-videoedit") ||
        value.includes("wan/2-7-r2v") ||
        (value.includes("sd") && !value.includes("sdxl")) ||
        (value.includes("grok-imagine") && (value.includes("/upscale") || value.includes("/extend")))
    );
}

function isImageModelName(model: string) {
    const value = model.toLowerCase();
    return !isVideoModelName(model) && !isAudioModelName(model) && (
        value.includes("image") ||
        value.includes("nano-banana") ||
        value.includes("seedream") ||
        value.includes("gpt-image") ||
        value.includes("cogview") ||
        value.includes("dall-e") ||
        value.includes("dalle") ||
        value.includes("imagen") ||
        value.includes("gemini-2.5-flash") ||
        value.includes("gemini-3-pro") ||
        value.includes("gemini-3.1-flash") ||
        value.includes("flux") ||
        value.includes("kontext") ||
        value.includes("4o-image") ||
        value.includes("4o image") ||
        value.includes("gpt-4o-image") ||
        value.includes("z-image") ||
        value.includes("qwen/image") ||
        value.includes("qwen2/image") ||
        value.includes("qwen/text-to-image") ||
        value.includes("qwen2/text-to-image") ||
        value.includes("ideogram") ||
        value.includes("recraft") ||
        value.includes("sdxl") ||
        value.includes("stable-diffusion") ||
        value.includes("midjourney") ||
        value.includes("wan2-7-image") ||
        value.includes("wan2.7-image") ||
        value.includes("wan/2-7-image") ||
        value.includes("topaz/image") ||
        value.includes("gemini-omni-character") ||
        (value.includes("grok-imagine") && !value.includes("video"))
    );
}

function isAudioModelName(model: string) {
    const value = model.toLowerCase();
    return value.includes("audio") || value.includes("tts") || value.includes("speech") || value.includes("voice") || value.includes("music") || value.includes("sound") || value.includes("elevenlabs") || value.includes("suno") || value.includes("lyrics") || value.includes("vocal") || value.includes("midi") || value.includes("wav");
}

function isTextModelName(model: string) {
    return !isImageModelName(model) && !isVideoModelName(model) && !isAudioModelName(model);
}

export function modelMatchesCapability(model: string, capability?: ModelCapability, protocol = "", modelCapabilities: ModelCapabilities = {}) {
    if (!capability) return true;
    if (Object.hasOwn(modelCapabilities, model)) return modelCapabilities[model] === capability;
    if (protocol === "autodl") {
        if (capability === "audio") return model === "indextts2-v1";
        return capability === "video" && (model.startsWith("minimax_h3_") || model === "wan2.2animate-v4-motion_retargeting");
    }
    if (protocol === "gemini") {
        const value = model.toLowerCase();
        const video = /^models\/veo-|^veo-/.test(value);
        const audio = value.includes("tts");
        const image = !video && !audio && value.includes("image");
        if (capability === "video") return video;
        if (capability === "audio") return audio;
        if (capability === "image") return image;
        return !video && !audio && !image;
    }
    if (capability === "image") return isImageModelName(model);
    if (capability === "video") return isVideoModelName(model);
    if (capability === "audio") return isAudioModelName(model);
    return isTextModelName(model);
}

export function filterModelsByCapability(models: string[], capability?: ModelCapability, protocol = "", modelCapabilities: ModelCapabilities = {}) {
    return capability ? models.filter((model) => modelMatchesCapability(model, capability, protocol, modelCapabilities)) : models;
}

export function selectableChannelModels(channel: { protocol?: LocalModelChannel["protocol"]; models: string[]; modelCapabilities?: ModelCapabilities; capability?: ModelCapability; gatewayModels?: GatewayModel[] }, capability?: ModelCapability): string[] {
    if (isWorkflowProtocol(channel.protocol || "") || capability && channel.capability && channel.capability !== capability) return [];
    if (!capability) return channel.models;
    if (channel.gatewayModels) return channel.gatewayModels.filter((model) => gatewayModelSupports(model, capability, modelMatchesCapability(model.id, capability))).map((model) => model.id);
    return filterModelsByCapability(channel.models, capability, channel.protocol || "", channel.modelCapabilities);
}

export function filterChannelModelsByCapability(channels: Array<{ protocol?: LocalModelChannel["protocol"]; models: string[]; modelCapabilities?: ModelCapabilities; capability?: ModelCapability; gatewayModels?: GatewayModel[] }>, capability: ModelCapability, allowedModels?: string[]) {
    const allowed = allowedModels ? new Set(allowedModels) : null;
    return normalizeModelList(channels.flatMap((channel) => selectableChannelModels(channel, capability))).filter((model) => !allowed || allowed.has(model));
}

export function selectableModelsByCapability(config: AiConfig, capability?: ModelCapability) {
    if (!capability) return config.models;
    const channels = config.channelMode === "remote" ? config.publicChannels.map((channel) => ({ ...channel, models: channel.models || [] })) : normalizeLocalChannels(config);
    return filterChannelModelsByCapability(channels, capability, config.models);
}

export function resolveModelForCapability(config: AiConfig, currentModel: string | undefined, capability: ModelCapability) {
    const configuredModel = capability === "image" ? config.imageModel : capability === "video" ? config.videoModel : capability === "audio" ? config.audioModel : config.textModel;
    const fallbackModel = capability === "image" ? defaultConfig.imageModel : capability === "video" ? defaultConfig.videoModel : capability === "audio" ? defaultConfig.audioModel : defaultConfig.textModel;
    const selectableModels = selectableModelsByCapability(config, capability);
    if (gatewayConfigEmbedded()) {
        const channelId = config[`${capability}ChannelId`];
        const channel = config.localChannels.find((item) => item.id === channelId);
        const available = channel ? selectableChannelModels(channel, capability) : [];
        if (currentModel) return currentModel;
        return configuredModel || available[0] || "";
    }
    const channels = config.channelMode === "remote" ? config.publicChannels : config.localChannels;
    const matches = (model: string | undefined) => Boolean(model && (selectableModels.length || channels.some((channel) => channel.models?.includes(model) && channel.modelCapabilities?.[model]) ? selectableModels.includes(model) : modelMatchesCapability(model, capability)));
    if (matches(currentModel)) return currentModel!;
    if (matches(configuredModel)) return configuredModel;
    return selectableModels[0] || (matches(fallbackModel) ? fallbackModel : "");
}

function isAiConfigReady(config: AiConfig, model: string): boolean {
    if (gatewayEmbeddedActive()) {
        try {
            captureGatewayExecution({ ...config, model, gatewayExecution: undefined });
            return true;
        } catch {
            return false;
        }
    }
    const channel = localChannelForActiveModel({ ...config, model });
    return Boolean(model.trim()) && (config.channelMode === "remote" || Boolean(channel?.baseUrl.trim() && channel?.apiKey.trim()));
}

function gatewayConfigPatch(config: AiConfig, gateway: GatewayConfig, catalogs: Record<number, GatewayModelCatalog>): AiConfig {
    const channels: LocalModelChannel[] = (gateway.tokens || []).map((token) => {
        const catalog = catalogs[token.id];
        const models = catalog?.status === "ready" ? catalog.models : [];
        return {
            id: gatewayChannelId(token.id), protocol: "openai", name: `${token.name || "未命名令牌"} · ${token.group}`,
            baseUrl: gateway.baseUrl, apiKey: "", models: models.map((model) => model.id), gatewayModels: models,
        };
    });
    const next: AiConfig = {
        ...config, channelMode: "local", baseUrl: gateway.baseUrl, apiKey: "", gatewayExecution: undefined,
        models: normalizeModelList(channels.flatMap((channel) => channel.models)), localChannels: channels, publicChannels: [],
        activeChannelId: "", imageWorkflowRef: undefined, videoWorkflowRef: undefined, audioWorkflowRef: undefined,
    };
    const modelsFor = (channelId: string, capability: ModelCapability) => {
        const channel = channels.find((item) => item.id === channelId);
        return channel ? selectableChannelModels(channel, capability) : [];
    };
    // 目录尚未拉完时不改默认，否则会在结果回来前反复换令牌。
    const catalogPending = !Object.keys(catalogs).length || Object.values(catalogs).some((catalog) => catalog.status === "loading");
    const autoChannels: Partial<Record<ModelCapability, boolean>> = { ...config.gatewayAutoChannels };
    for (const capability of gatewayCapabilities) {
        const channelKey = `${capability}ChannelId` as const;
        const modelKey = `${capability}Model` as const;
        const current = gatewayTokenId(next[channelKey]) ? next[channelKey] : "";
        // 自动挑选的令牌若没有该类模型就换一枚有模型的；用户手动指定的保留原样并提示。
        const auto = config.gatewayAutoChannels?.[capability] !== false;
        const needsRepair = !current || (auto && !catalogPending && modelsFor(current, capability).length === 0);
        if (needsRepair) {
            const better = channels.find((channel) => selectableChannelModels(channel, capability).length > 0)?.id || channels[0]?.id || "";
            if (better !== current) autoChannels[capability] = true;
            next[channelKey] = better;
        }
        const available = modelsFor(next[channelKey], capability);
        if (!available.includes(next[modelKey])) next[modelKey] = available[0] || "";
        next[`${capability}Models`] = filterChannelModelsByCapability(channels, capability);
    }
    next.gatewayAutoChannels = autoChannels;
    return next;
}

const accountConfigStorage: PersistStorage<ConfigStore> = {
    getItem: async () => null,
    setItem: async (_name, value) => {
        const key = configAccount;
        const user = useUserStore.getState();
        if (!key || applyingAccountConfig || user.runtimeMode === "pending" || user.runtimeMode === "embedded" && !user.gatewayUserId || key !== accountScopedKey(CONFIG_STORE_KEY, user.accountSessionKey())) return;
        const config = value.state.config;
        const data = gatewayEmbeddedActive()
            ? { ...config, baseUrl: "", apiKey: "", models: [], localChannels: [], publicChannels: [], gatewayExecution: undefined, activeChannelId: "" }
            : config;
        await localForageStorage.setItem(key, JSON.stringify({ ...value, state: { config: data } }));
    },
    removeItem: async () => {},
};

export async function hydrateAccountConfig(): Promise<void> {
    const user = useUserStore.getState();
    if (user.runtimeMode === "pending" || user.runtimeMode === "embedded" && !user.gatewayUserId) return;
    const accountKey = user.accountSessionKey();
    const key = accountScopedKey(CONFIG_STORE_KEY, accountKey);
    if (configAccount === key) return;
    const revision = ++configHydrationRevision;
    const identityRevision = user.identityRevision;
    configAccount = "";
    const stored = await localForageStorage.getItem(key);
    let parsed: { state?: { config?: Partial<AiConfig> } } | null = null;
    try {
        const legacy = !stored && user.runtimeMode === "standalone" && !accountKey && typeof window !== "undefined" ? window.localStorage.getItem(CONFIG_STORE_KEY) : null;
        parsed = JSON.parse(stored || legacy || "null");
    } catch {}
    if (revision !== configHydrationRevision || identityRevision !== useUserStore.getState().identityRevision || accountKey !== useUserStore.getState().accountSessionKey()) return;
    applyingAccountConfig = true;
    try {
        const current = useConfigStore.getState();
        const merged = useConfigStore.persist.getOptions().merge?.({ config: parsed?.state?.config || {} }, current) || current;
        const config = current.gateway?.embedded ? gatewayConfigPatch(merged.config, current.gateway, current.gatewayCatalogs) : merged.config;
        useConfigStore.setState({ config });
        configAccount = key;
    } finally {
        applyingAccountConfig = false;
    }
}

export function resetAccountConfig(): void {
    configAccount = "";
    configHydrationRevision++;
    applyingAccountConfig = true;
    try {
        useConfigStore.setState({ config: defaultConfig, isConfigOpen: false, shouldPromptContinue: false });
    } finally {
        applyingAccountConfig = false;
    }
}

export async function saveAccountConfig(): Promise<void> {
    await accountConfigStorage.setItem(CONFIG_STORE_KEY, { state: useConfigStore.getState(), version: 0 });
}

export const useConfigStore = create<ConfigStore>()(
    persist(
        (set, get) => ({
            config: defaultConfig,
            publicSettings: null,
            isPublicSettingsLoading: false,
            isConfigOpen: false,
            shouldPromptContinue: false,
            gatewayLocked: false,
            gateway: null,
            gatewayLoading: false,
            gatewayError: false,
            gatewayCatalogs: {},
            updateConfig: (key, value) =>
                set((state) => ({
                    config: {
                        ...state.config,
                        [key]: value,
                    },
                })),
            loadPublicSettings: async () => {
                if (get().isPublicSettingsLoading) return;
                set({ isPublicSettingsLoading: true });
                try {
                    set({ publicSettings: await apiGet<AdminPublicSettings>("/api/settings") });
                } finally {
                    set({ isPublicSettingsLoading: false });
                }
            },
            isAiConfigReady: (config, model) => isAiConfigReady(config, model),
            openConfigDialog: (shouldPromptContinue = false) => set({ isConfigOpen: true, shouldPromptContinue }),
            setConfigDialogOpen: (isConfigOpen) => set({ isConfigOpen }),
            clearPromptContinue: () => set({ shouldPromptContinue: false }),
            refreshGateway: async () => {
                const sequence = ++gatewayRefreshSequence;
                set({ gatewayLoading: true, gatewayError: false });
                try {
                    const gateway = await fetchGatewayConfig();
                    if (sequence !== gatewayRefreshSequence) return;
                    if (get().gateway?.userId !== gateway.userId || get().gateway?.authenticated !== gateway.authenticated) {
                        gatewayRevision++;
                        gatewayModelRequests.clear();
                        set({ gatewayCatalogs: {} });
                    }
                    set((state) => ({
                        gateway, gatewayLocked: gateway.locked,
                        ...(gateway.embedded && configAccount === `${CONFIG_STORE_KEY}:gateway:${gateway.userId}` ? { config: gatewayConfigPatch(state.config, gateway, state.gatewayCatalogs) } : {}),
                    }));
                } catch (error) {
                    if (sequence === gatewayRefreshSequence) set({ gatewayError: true });
                    throw error;
                } finally {
                    if (sequence === gatewayRefreshSequence) set({ gatewayLoading: false });
                }
            },
            loadGatewayModels: async (tokenId, force = false) => {
                const gateway = get().gateway;
                const user = useUserStore.getState();
                if (!gateway?.embedded || !gateway.authenticated || gateway.userId !== user.gatewayUserId) return;
                // 不指定令牌时把每枚令牌的目录都拉回来：只有知道哪枚令牌有哪类模型，
                // 才能把图片/视频/文本/音频各自默认到真正可用的令牌上。
                const ids = tokenId
                    ? [tokenId]
                    : gateway.tokens.slice(0, GATEWAY_CATALOG_TOKEN_LIMIT).map((token) => token.id);
                await Promise.all(ids.map(async (id) => {
                    if (!gateway.tokens.some((token) => token.id === id)) return;
                    const key = `${gateway.userId}:${id}`;
                    const existing = gatewayModelRequests.get(key);
                    if (existing) return existing;
                    if (!force && get().gatewayCatalogs[id]?.status === "ready") return;
                    const revision = gatewayRevision;
                    const identityRevision = user.identityRevision;
                    const accountKey = user.accountSessionKey();
                    set((state) => {
                        const catalogs = { ...state.gatewayCatalogs, [id]: { status: "loading" as const, models: [] } };
                        return { gatewayCatalogs: catalogs, config: gatewayConfigPatch(state.config, gateway, catalogs) };
                    });
                    const request = (async () => {
                        let catalog: GatewayModelCatalog;
                        try {
                            catalog = { status: "ready", models: await fetchGatewayModels(gateway.baseUrl, id) };
                        } catch (error) {
                            catalog = { status: "error", models: [], error: error instanceof Error ? error.message : "模型加载失败，请重试" };
                        }
                        if (revision !== gatewayRevision || identityRevision !== useUserStore.getState().identityRevision || accountKey !== useUserStore.getState().accountSessionKey() || get().gateway?.userId !== gateway.userId) return;
                        set((state) => ({ gatewayCatalogs: { ...state.gatewayCatalogs, [id]: catalog }, config: gatewayConfigPatch(state.config, state.gateway!, { ...state.gatewayCatalogs, [id]: catalog }) }));
                    })().finally(() => {
                        if (gatewayModelRequests.get(key) === request) gatewayModelRequests.delete(key);
                    });
                    gatewayModelRequests.set(key, request);
                    await request;
                }));
            },
            selectGatewayToken: async (capability, tokenId) => {
                const gateway = get().gateway;
                if (!gateway?.tokens.some((token) => token.id === tokenId)) throw new Error("所选令牌不可用");
                const channelId = gatewayChannelId(tokenId);
                // 用户手动指定后不再自动改回，选择失效时由界面明确提示。
                set((state) => ({
                    config: {
                        ...state.config,
                        [`${capability}ChannelId`]: channelId,
                        [`${capability}Model`]: state.config[`${capability}ChannelId`] === channelId ? state.config[`${capability}Model`] : "",
                        gatewayAutoChannels: { ...state.config.gatewayAutoChannels, [capability]: false },
                    },
                }));
                await get().loadGatewayModels(tokenId);
                set((state) => {
                    if (state.config[`${capability}ChannelId`] !== channelId || state.config[`${capability}Model`]) return {};
                    const channel = state.config.localChannels.find((item) => item.id === channelId);
                    return { config: { ...state.config, [`${capability}Model`]: channel ? selectableChannelModels(channel, capability)[0] || "" : "" } };
                });
            },
            resetGateway: () => {
                gatewayRevision++;
                gatewayRefreshSequence++;
                gatewayModelRequests.clear();
                set({ gateway: null, gatewayLocked: true, gatewayLoading: false, gatewayError: false, gatewayCatalogs: {} });
            },
        }),
        {
            name: CONFIG_STORE_KEY,
            storage: accountConfigStorage,
            skipHydration: true,
            partialize: (state) => ({ config: state.config }) as StorageValue<ConfigStore>["state"],
            merge: (persisted, current) => {
                const persistedState = (persisted || {}) as Partial<ConfigStore>;
                const persistedConfig = (persistedState.config || {}) as Partial<AiConfig>;
                const config = { ...defaultConfig, ...persistedConfig };
                const localChannels = normalizeLocalChannels(config);
                const modelChannels = localChannels.filter((channel) => !isWorkflowProtocol(channel.protocol));
                const localModels = normalizeModelList(modelChannels.flatMap((channel) => channel.models));
                return {
                    ...current,
                    config: {
                        ...config,
                        localChannels,
                        models: localModels,
                        baseUrl: modelChannels[0]?.baseUrl || config.baseUrl,
                        apiKey: modelChannels[0]?.apiKey || config.apiKey,
                        imageChannelId: config.imageChannelId || modelChannels[0]?.id || "",
                        videoChannelId: config.videoChannelId || modelChannels[0]?.id || "",
                        textChannelId: config.textChannelId || modelChannels[0]?.id || "",
                        audioChannelId: config.audioChannelId || modelChannels[0]?.id || "",
                        activeChannelId: config.activeChannelId || "",
                        syncStorageConfig: config.syncStorageConfig === true,
                        syncWebDAVStorageConfig: config.syncWebDAVStorageConfig === true,
                        channelMode: config.channelMode || "remote",
                        imageModel: config.imageModel || config.model,
                        videoModel: config.videoModel || "grok-imagine-video",
                        textModel: config.textModel || config.model,
                        audioModel: config.audioModel || defaultConfig.audioModel,
                        audioVoice: config.audioVoice || defaultConfig.audioVoice,
                        audioFormat: config.audioFormat || defaultConfig.audioFormat,
                        audioSpeed: config.audioSpeed || defaultConfig.audioSpeed,
                        grokTtsVoice: config.grokTtsVoice || defaultConfig.grokTtsVoice,
                        grokTtsLanguage: config.grokTtsLanguage || defaultConfig.grokTtsLanguage,
                        grokTtsFormat: config.grokTtsFormat || defaultConfig.grokTtsFormat,
                        grokTtsSpeed: config.grokTtsSpeed || defaultConfig.grokTtsSpeed,
                        glmTtsVoice: config.glmTtsVoice || defaultConfig.glmTtsVoice,
                        glmTtsFormat: config.glmTtsFormat || defaultConfig.glmTtsFormat,
                        glmTtsSpeed: config.glmTtsSpeed || defaultConfig.glmTtsSpeed,
                        geminiTtsVoice: config.geminiTtsVoice || defaultConfig.geminiTtsVoice,
                        systemPrompts: config.systemPrompts?.image ? config.systemPrompts : defaultConfig.systemPrompts,
                        audioInstructions: config.audioInstructions || "",
                        videoSeconds: config.videoSeconds || "6",
                        videoMode: config.videoMode || "std",
                        videoNegativePrompt: config.videoNegativePrompt || "",
                        videoMultiShot: config.videoMultiShot || "false",
                        videoShotType: config.videoShotType || "intelligence",
                        videoMultiPrompt: Array.isArray(config.videoMultiPrompt) && config.videoMultiPrompt.length ? config.videoMultiPrompt : defaultConfig.videoMultiPrompt,
                        videoElementList: Array.isArray(config.videoElementList) && config.videoElementList.length ? config.videoElementList : defaultConfig.videoElementList,
                        vquality: config.vquality || "720",
                        videoGenerateAudio: config.videoGenerateAudio || defaultConfig.videoGenerateAudio,
                        videoWatermark: config.videoWatermark || "false",
                        videoCharacterOrientation: config.videoCharacterOrientation === "image" ? "image" : "video",
                        canvasImageCount: config.canvasImageCount || "1",
                        imageModels: filterChannelModelsByCapability(modelChannels, "image"),
                        videoModels: filterChannelModelsByCapability(modelChannels, "video"),
                        textModels: filterChannelModelsByCapability(modelChannels, "text"),
                        audioModels: filterChannelModelsByCapability(modelChannels, "audio"),
                    },
                };
            },
        },
    ),
);

function normalizeModelList(models: string[]) {
    return Array.from(new Set((models || []).map((model) => model.trim()).filter(Boolean)));
}

export function useEffectiveConfig() {
    const config = useConfigStore((state) => state.config);
    const modelChannel = useConfigStore((state) => state.publicSettings?.modelChannel || null);
    const token = useUserStore((state) => state.token);
    const user = useUserStore((state) => state.user);
    const canUseRemoteChannel = Boolean(token && user && (user.role === "admin" || modelChannel?.allowUserRemoteChannel === true));
    return useMemo(() => resolveEffectiveConfig(config, modelChannel, canUseRemoteChannel), [canUseRemoteChannel, config, modelChannel]);
}

export function buildApiUrl(baseUrl: string, path: string) {
    let normalizedBaseUrl = baseUrl.trim().replace(/\/+$/, "");
    normalizedBaseUrl = normalizeVersionedBaseUrl(normalizedBaseUrl);
    const lowerBaseUrl = normalizedBaseUrl.toLowerCase();
    const apiBaseUrl = lowerBaseUrl.endsWith("/v1") || lowerBaseUrl.endsWith("/api/v3") || lowerBaseUrl.endsWith("/api/plan/v3") || lowerBaseUrl.endsWith("/api/paas/v4") ? normalizedBaseUrl : `${normalizedBaseUrl}/v1`;
    return `${apiBaseUrl}${path}`;
}

function normalizeVersionedBaseUrl(baseUrl: string) {
    try {
        const url = new URL(baseUrl);
        const path = url.pathname.replace(/\/+$/, "");
        const lowerPath = path.toLowerCase();
        for (const versionPath of ["/api/plan/v3", "/api/paas/v4"]) {
            const versionIndex = lowerPath.indexOf(versionPath);
            if (versionIndex < 0) continue;
            const end = versionIndex + versionPath.length;
            if (lowerPath.length !== end && lowerPath[end] !== "/") continue;
            url.pathname = path.slice(0, end);
            url.search = "";
            url.hash = "";
            return url.toString().replace(/\/+$/, "");
        }
        return baseUrl;
    } catch {
        return baseUrl;
    }
}

// 渠道声明的能力只认这四种取值，其余（含历史脏数据）一律视为未声明。
function normalizeChannelCapability(value: unknown): ModelCapability | undefined {
    return value === "image" || value === "video" || value === "text" || value === "audio" ? value : undefined;
}

export function normalizeLocalChannels(config: Partial<AiConfig>): LocalModelChannel[] {
    const channels = Array.isArray(config.localChannels) ? config.localChannels : [];
    const normalized: LocalModelChannel[] = channels.map((channel, index) => ({
        id: channel.id || `local-${index + 1}`,
        protocol: channel.protocol || "openai",
        name: typeof channel.name === "string" ? channel.name : `本地渠道 ${index + 1}`,
        baseUrl: channel.baseUrl || "",
        apiKey: channel.apiKey || "",
        models: Array.isArray(channel.models) ? channel.models.filter(Boolean) : [],
        capability: normalizeChannelCapability(channel.capability),
        modelCapabilities: channel.modelCapabilities || {},
        ...(channel.gatewayModels ? { gatewayModels: channel.gatewayModels } : {}),
        ...(isWorkflowProtocol(channel.protocol || "") ? {
            uploadApiKey: channel.uploadApiKey || "",
            bridgeId: channel.bridgeId || "",
            comfyUrl: channel.comfyUrl || "",
            workflowDir: channel.workflowDir || "",
            workflowSummaries: Array.isArray(channel.workflowSummaries) ? channel.workflowSummaries : [],
        } : {}),
    }));
    if (!normalized.length && !gatewayConfigEmbedded()) {
        normalized.push({ id: "local-default", protocol: "openai", name: "本地直连", baseUrl: config.baseUrl || defaultConfig.baseUrl, apiKey: config.apiKey || "", models: Array.isArray(config.models) ? config.models.filter(Boolean) : [] });
    }
    return normalized;
}

export function channelIdForActiveModel(config: AiConfig): string {
    // 内置模式下节点可以显式指定令牌；显式选择必须原样使用，失效时报错而不是静默换令牌。
    if (gatewayConfigEmbedded() && config.activeChannelId) return config.activeChannelId;
    const channels = (config.channelMode === "remote" ? config.publicChannels : normalizeLocalChannels(config)).filter((channel) => !isWorkflowProtocol(channel.protocol || ""));
    const selectedChannelId = config.model === config.imageModel ? config.imageChannelId : config.model === config.videoModel ? config.videoChannelId : config.model === config.audioModel ? config.audioChannelId : config.model === config.textModel ? config.textChannelId : "";
    const selectedChannel = channels.find((channel) => channel.id === selectedChannelId);
    if (config.activeChannelId && channels.some((channel) => channel.id === config.activeChannelId && channel.models?.includes(config.model))) return config.activeChannelId;
    if (selectedChannel?.protocol === "gemini" || selectedChannel?.protocol === "autodl") return selectedChannelId;
    if (!selectedChannel) {
        const geminiChannel = channels.find((channel) => channel.protocol === "gemini" && (channel.models || []).includes(config.model));
        if (geminiChannel) return geminiChannel.id || "";
    }
    if (modelMatchesCapability(config.model, "image") && config.imageChannelId) return config.imageChannelId;
    if (modelMatchesCapability(config.model, "video") && config.videoChannelId) return config.videoChannelId;
    if (modelMatchesCapability(config.model, "audio") && config.audioChannelId) return config.audioChannelId;
    if (modelMatchesCapability(config.model, "text") && config.textChannelId) return config.textChannelId;
    if (config.activeChannelId) return config.activeChannelId;
    if (config.model === config.videoModel) return config.videoChannelId;
    if (config.model === config.textModel) return config.textChannelId;
    if (config.model === config.audioModel) return config.audioChannelId;
    return config.imageChannelId;
}

export function localChannelForActiveModel(config: AiConfig) {
    const channels = normalizeLocalChannels(config).filter((channel) => !isWorkflowProtocol(channel.protocol));
    const preferredId = channelIdForActiveModel(config);
    if (gatewayConfigEmbedded()) return channels.find((channel) => channel.id === preferredId);
    return channels.find((channel) => channel.id === preferredId && channel.models.includes(config.model)) || channels.find((channel) => channel.models.includes(config.model)) || channels.find((channel) => channel.id === preferredId) || channels[0];
}

export function channelProtocolForConfig(config: AiConfig): LocalModelChannel["protocol"] {
    const channel = config.channelMode === "remote"
        ? config.publicChannels.find((item) => item.id === channelIdForActiveModel(config)) || config.publicChannels.find((item) => !isWorkflowProtocol(item.protocol || ""))
        : localChannelForActiveModel(config);
    return channel?.protocol || "openai";
}

export type { DirectAIProvider } from "@/lib/model-channel";

export function directAIProviderForConfig(config: AiConfig): DirectAIProvider | null {
    return directAIProviderForProtocol(channelProtocolForConfig(config));
}
