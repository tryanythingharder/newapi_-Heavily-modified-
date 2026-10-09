import { apiGet } from "./request";

export type GatewayChannelConfig = {
    locked: boolean;
    baseUrl: string;
    apiKey: string;
};

/**
 * 读取受信网关（new-api）下发的渠道配置。嵌入 new-api 时它返回 locked=true 与
 * 固定的上游地址、当前用户自己的密钥，用户无需在本应用里配置任何渠道信息；
 * 独立部署时 locked=false，行为与之前一致。
 */
export async function fetchGatewayConfig() {
    return apiGet<GatewayChannelConfig>("/api/gateway/config");
}
