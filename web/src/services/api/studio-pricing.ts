import type { PriceStatus, Pricing } from "@/app/(user)/studio/price-estimate";

async function publicData<T>(path: string, signal: AbortSignal): Promise<T> {
    const response = await fetch(path, { signal, credentials: "same-origin", redirect: "error", cache: "no-store" });
    if (!response.ok) throw new Error("主站价格暂不可用");
    const body = await response.json();
    if (body?.success !== true || !body.data) throw new Error("主站价格暂不可用");
    return body;
}

export async function fetchStudioPrices(signal: AbortSignal) {
    const [pricing, status] = await Promise.all([
        publicData<Pricing>("/api/pricing", signal),
        publicData<{ data: PriceStatus }>("/api/status", signal),
    ]);
    if (!Array.isArray(pricing.data)) throw new Error("主站价格格式无效");
    return { pricing, status: status.data };
}
