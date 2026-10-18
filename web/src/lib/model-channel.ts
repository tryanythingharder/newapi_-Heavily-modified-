// 渠道预设只提供通用协议。
export const modelChannelProtocols = [
    { value: "openai", label: "OpenAI", baseUrl: "https://relaycat.best" },
    { value: "gemini", label: "Gemini", baseUrl: "https://generativelanguage.googleapis.com" },
    { value: "grok2api", label: "Grok2API", baseUrl: "" },
    { value: "comfyui", label: "ComfyUI", baseUrl: "" },
] as const;

// 厂商专用协议仅保留标识，用于兼容既有渠道数据与相关分支逻辑，不再作为可选预设，也没有默认地址。
const vendorProtocols = ["minimax", "apimart", "88api", "tokendance", "runninghub", "autodl", "ark", "kie", "mimo"] as const;

export type ModelChannelProtocol = (typeof modelChannelProtocols)[number]["value"] | (typeof vendorProtocols)[number];
export type DirectAIProvider = "apimart" | "tokendance" | "autodl" | "ark" | "kie";
export const modelChannelProtocolOptions = modelChannelProtocols.map(({ value, label }) => ({ label, value }));
export const modelChannelDefaultBaseUrls = Object.fromEntries([
    ...modelChannelProtocols.map(({ value, baseUrl }) => [value, baseUrl]),
    ...vendorProtocols.map((value) => [value, ""]),
]) as Record<ModelChannelProtocol, string>;

export const tokenDanceAppUrl = "https://infinite-canvas";

// 界面展示用协议名：厂商专用标识不直接暴露，避免看起来像单独一套渠道。
const protocolDisplayLabels: Record<string, string> = { "88api": "通用视频" };

export function modelChannelProtocolLabel(protocol: string) {
    return protocolDisplayLabels[protocol] || protocol || "openai";
}

export function modelChannelAttributionHeaders(protocol: string) {
    return protocol === "tokendance" ? { "X-App-URL": tokenDanceAppUrl } : {};
}

const directRequestProviders: ReadonlySet<string> = new Set<DirectAIProvider>(["apimart", "tokendance", "autodl", "ark", "kie"]);

export function directAIProviderForProtocol(protocol: string): DirectAIProvider | null {
    return directRequestProviders.has(protocol) ? protocol as DirectAIProvider : null;
}

export function isWorkflowProtocol(protocol: string): protocol is "runninghub" | "comfyui" {
    return protocol === "runninghub" || protocol === "comfyui";
}
