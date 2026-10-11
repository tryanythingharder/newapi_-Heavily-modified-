import axios from "axios";

import { apiGet } from "./request";

export type GatewayTokenOption = {
    id: number;
    name: string;
    group: string;
};

/**
 * 网关（new-api）下发的内置模式配置。内置模式下账号、渠道与计费全部由网关提供：
 * baseUrl 是站内中转入口，请求带上浏览器会话即可，前端不接收也不保存任何密钥。
 * 独立部署时 embedded=false，其余字段为空。
 */
export type GatewayConfig = {
    embedded: boolean;
    locked: boolean;
    authenticated: boolean;
    usable: boolean;
    /** login-required | no-token | token-unavailable | ok | gateway-required */
    reason: string;
    userId?: string;
    tokenId?: number;
    tokens: GatewayTokenOption[];
    baseUrl: string;
};

/**
 * 读取网关配置。传入 tokenId 时按该令牌校验可用性，用于切换令牌后的复核。
 */
export async function fetchGatewayConfig(tokenId?: number) {
    return apiGet<GatewayConfig>("/api/gateway/config", undefined, undefined, tokenId ? { "X-Canvas-Token-Id": String(tokenId) } : undefined);
}

/**
 * 读取当前令牌可用模型。请求打到站内中转入口，身份由浏览器会话携带，不需要密钥。
 */
export type GatewayModel = { id: string; supportedEndpointTypes: string[] };

export async function fetchGatewayModels(baseUrl: string, tokenId: number): Promise<GatewayModel[]> {
    if (!baseUrl.startsWith("/") || baseUrl.startsWith("//")) throw new Error("站内中转地址无效");
    const response = await axios.get<{ data?: Array<{ id?: string; supported_endpoint_types?: string[] }>; error?: { message?: string } }>(`${baseUrl}/models`, {
        headers: { "X-Canvas-Token-Id": String(tokenId) },
        timeout: 30_000,
        validateStatus: () => true,
    });
    if (response.status < 200 || response.status >= 300) throw new Error(response.data?.error?.message || "读取模型列表失败");
    if (!Array.isArray(response.data?.data)) throw new Error("模型列表格式无效，请重试");
    const models = new Map<string, GatewayModel>();
    for (const item of response.data.data) {
        if (typeof item.id !== "string" || !item.id.trim()) continue;
        models.set(item.id, {
            id: item.id,
            supportedEndpointTypes: Array.isArray(item.supported_endpoint_types) ? item.supported_endpoint_types.filter((type) => typeof type === "string") : [],
        });
    }
    return [...models.values()];
}
