"use client";

import { useQuery } from "@tanstack/react-query";

import { gatewayTokenId } from "@/lib/gateway-models";
import { useConfigStore } from "@/stores/use-config-store";
import { studioPriceText, type PriceStatus, type Pricing, type StudioPriceProps } from "./price-estimate";

async function publicData<T>(path: string, signal: AbortSignal): Promise<T> {
    const response = await fetch(path, { signal, credentials: "omit", redirect: "error" });
    if (!response.ok) throw new Error("主站价格暂不可用");
    const body = await response.json();
    if (body?.success !== true || !body.data) throw new Error("主站价格暂不可用");
    return body;
}

export function StudioPrice(props: StudioPriceProps) {
    const gateway = useConfigStore((state) => state.gateway);
    const channelId = useConfigStore((state) => props.channelId ?? state.config[`${props.kind}ChannelId`]);
    const token = gateway?.tokens?.find((item) => item.id === gatewayTokenId(channelId));
    const enabled = Boolean(gateway?.embedded && gateway.authenticated && token && props.model);
    const { data, isPending } = useQuery({
        queryKey: ["studio", "public-pricing", gateway?.userId],
        enabled,
        staleTime: 60_000,
        refetchOnWindowFocus: true,
        queryFn: async ({ signal }) => {
            const [pricing, status] = await Promise.all([
                publicData<Pricing>("/api/pricing", signal),
                publicData<{ data: PriceStatus }>("/api/status", signal).catch(() => undefined),
            ]);
            if (!Array.isArray(pricing.data)) throw new Error("主站价格格式无效");
            return { pricing, status: status?.data };
        },
    });
    if (!enabled || !token || isPending) return null;
    return (
        <span className="text-xs tabular-nums text-[var(--ant-color-text-secondary)]" title="按主站公开价格展示，实际费用以主站结算为准">
            {data ? studioPriceText(props, token.group, data.pricing, data.status) : "暂无公开价格"}
        </span>
    );
}
