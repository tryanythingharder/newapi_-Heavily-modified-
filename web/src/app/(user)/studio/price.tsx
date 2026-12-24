"use client";

import { useQuery } from "@tanstack/react-query";

import { gatewayTokenId } from "@/lib/gateway-models";
import { useConfigStore } from "@/stores/use-config-store";
import { fetchStudioPrices } from "@/services/api/studio-pricing";
import { studioPriceText, type StudioPriceProps } from "./price-estimate";

export function StudioPrice({ fallback = null, ...props }: StudioPriceProps & { fallback?: string | null }) {
    const gateway = useConfigStore((state) => state.gateway);
    const channelId = useConfigStore((state) => props.channelId ?? state.config[`${props.kind}ChannelId`]);
    const token = gateway?.tokens?.find((item) => item.id === gatewayTokenId(channelId));
    const enabled = Boolean(gateway?.embedded && gateway.authenticated && token && props.model);
    const { data, isPending } = useQuery({
        queryKey: ["studio", "public-pricing", gateway?.userId],
        enabled,
        staleTime: 60_000,
        refetchOnWindowFocus: true,
        queryFn: ({ signal }) => fetchStudioPrices(signal),
    });
    if (!enabled || !token || isPending) return fallback;
    return (
        <span className="text-xs tabular-nums text-[var(--ant-color-text-secondary)]" title="按主站公开价格展示，实际费用以主站结算为准">
            {data ? studioPriceText(props, token.group, data.pricing, data.status) : "暂无公开价格"}
        </span>
    );
}
