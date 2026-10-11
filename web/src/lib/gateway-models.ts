import type { GatewayModel } from "@/services/api/gateway";
import type { ModelCapability } from "@/stores/use-config-store";

export function gatewayChannelId(tokenId: number): string {
    return `gateway:${tokenId}`;
}

export function gatewayTokenId(channelId: string | undefined): number | undefined {
    if (!channelId || !/^gateway:[1-9]\d*$/.test(channelId)) return undefined;
    const id = Number(channelId.slice("gateway:".length));
    return Number.isSafeInteger(id) ? id : undefined;
}

/**
 * 主站声明的端点类型里只有这两种能明确指向某一类媒体能力；其余（openai、
 * anthropic、gemini…）表达的是协议，不是模型类型，视频/音频渠道尤其常常不声明
 * 专用类型。
 */
const MEDIA_ENDPOINTS: Partial<Record<ModelCapability, string>> = {
    image: "image-generation",
    video: "openai-video",
};

/**
 * 判断主站返回的模型属于哪一类。主站已经按令牌的分组与模型限制放行过一遍，这里只做
 * 归类：声明了媒体端点就以它为准，没声明则回退到按模型名判断，避免把主站已放行的
 * 模型（例如不声明 openai-video 的 Seedance 渠道）误藏起来。
 */
export function gatewayModelSupports(model: GatewayModel, capability: ModelCapability, nameMatches: boolean): boolean {
    const declared = (Object.entries(MEDIA_ENDPOINTS) as Array<[ModelCapability, string]>).find(([, endpoint]) => model.supportedEndpointTypes.includes(endpoint));
    if (declared) return declared[0] === capability;
    return nameMatches;
}
