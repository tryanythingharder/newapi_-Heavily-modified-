export type StudioPriceProps = {
    model: string;
    channelId?: string;
    kind: "image" | "video" | "text";
    count?: number;
    seconds?: number;
    resolution?: string;
};

type Usage = { unit?: string; unitLabel?: { zh?: string }; enum?: string[] };
type ModelPrice = {
    model_name: string;
    enable_groups: string[];
    quota_type: number;
    model_price?: number;
    model_ratio?: number;
    completion_ratio?: number;
    billing_mode?: string;
    billing_expr?: string;
    billing_usage_schema?: Record<string, Usage>;
};

export type Pricing = { data: ModelPrice[]; group_ratio: Record<string, number> };
export type PriceStatus = { quota_display_type?: string; usd_exchange_rate?: number; custom_currency_symbol?: string; custom_currency_exchange_rate?: number };

function valid(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function currency(status?: PriceStatus) {
    if (status?.quota_display_type === "CNY" && valid(status.usd_exchange_rate) && status.usd_exchange_rate > 0) return { symbol: "¥", rate: status.usd_exchange_rate };
    if (status?.quota_display_type === "CUSTOM" && status.custom_currency_symbol?.trim() && valid(status.custom_currency_exchange_rate) && status.custom_currency_exchange_rate > 0) {
        return { symbol: status.custom_currency_symbol.trim(), rate: status.custom_currency_exchange_rate };
    }
    // 与主站价格表一致，TOKENS 模式下价格仍以美元表示。
    return { symbol: "$", rate: 1 };
}

const numbers = new Intl.NumberFormat("zh-CN", { maximumSignificantDigits: 8 });

// 只解析完整的单价规则。拒绝拼接执行主站表达式，条件、附加费用或单位不明时退回计费说明。
function taskRate(expr: string, schema: Record<string, Usage>, props: StudioPriceProps) {
    const field = props.kind === "video" ? "seconds" : "image_count";
    if (props.kind === "text" || schema[field]?.unit !== (props.kind === "video" ? "second" : "count")) return;
    const leaf = /^tier\("[^"\\]*",u\("(seconds|image_count)"\)\*(\d+(?:\.\d+)?)\)$/;
    const flat = expr.match(leaf);
    if (flat?.[1] === field) return Number(flat[2]);

    // 只接受插件声明的分辨率，防止未知值落入最后一档。
    const options = schema.resolution?.enum;
    if (!props.resolution || !Array.isArray(options)) return;
    const values = options.filter((value) => typeof value === "string" && value.toLowerCase() === props.resolution?.trim().toLowerCase());
    if (values.length !== 1) return;
    let selected: number | undefined;
    let depth = 0;
    let rest = expr;
    while (rest.startsWith('u("resolution")')) {
        const branch = rest.match(/^u\("resolution"\)=="([^"\\]+)"\?(tier\("[^"\\]*",u\("[\w]+"\)\*[\d.]+\)):(\(?)/);
        if (!branch || !options.includes(branch[1])) return;
        const price = branch[2].match(leaf);
        if (price?.[1] !== field) return;
        if (branch[1] === values[0]) selected ??= Number(price[2]);
        if (branch[3]) depth++;
        rest = rest.slice(branch[0].length);
    }
    if (!rest.endsWith(")".repeat(depth))) return;
    const fallback = rest.slice(0, rest.length - depth).match(leaf);
    if (fallback?.[1] === field) return selected ?? Number(fallback[2]);
}

function ruleFor(row: ModelPrice, kind: StudioPriceProps["kind"]) {
    const expr = row.billing_expr || "";
    if (!row.billing_mode && !expr || row.billing_mode === "ratio" && !expr) {
        if (row.quota_type === 1) return kind === "image" ? "按张计费" : "按次计费";
        if (row.quota_type === 0) return "按 Token 计费";
    }
    const units = new Set<string>();
    for (const [, key] of expr.matchAll(/\bu\(\s*"([\w]+)"\s*\)/g)) {
        const usage = row.billing_usage_schema?.[key];
        if (usage?.unit === "second") units.add("秒");
        if (usage?.unit === "token") units.add("Token");
        if (usage?.unit === "credit") units.add("积分");
        if (usage?.unit === "count") units.add(usage.unitLabel?.zh || "数量");
    }
    if (units.size) return "按" + [...units].join("、") + "分档计费";
    if (/\bimage_count\b/.test(expr)) return "按张及参数计费";
    if (/\bfixed\(/.test(expr)) return "按次及参数计费";
    if (/\b(p|c|cr|img|img_cr)\s*\*/.test(expr)) return "按 Token 分档计费";
    return "按主站定价规则结算";
}

export type StudioQuote = { text: string; amount?: number; currency?: string; version?: string };

export function studioQuote(props: StudioPriceProps, group: string, pricing: Pricing, status?: PriceStatus): StudioQuote {
    const quote: StudioQuote = { text: "" };
    quote.text = describePrice(props, group, pricing, status, quote);
    return quote;
}

export function studioPriceText(props: StudioPriceProps, group: string, pricing: Pricing, status?: PriceStatus): string {
    return studioQuote(props, group, pricing, status).text;
}

function describePrice(props: StudioPriceProps, group: string, pricing: Pricing, status: PriceStatus | undefined, quote: StudioQuote): string {
    const row = pricing.data.find((item) => item?.model_name === props.model);
    if (!row) return "暂无公开价格";
    quote.version = JSON.stringify([row, group, pricing.group_ratio?.[group], status]);
    const rule = ruleFor(row, props.kind);
    if (group === "auto") return rule + " · 按实际路由分组结算";
    const ratio = pricing.group_ratio?.[group];
    if (!group || !valid(ratio) || !Array.isArray(row.enable_groups) || !row.enable_groups.some((name) => name === group || name === "all")) return rule + " · 暂无分组价";

    const { symbol, rate } = currency(status);
    const suffix = " · 分组 ×" + ratio;
    const money = (usd: number) => symbol + numbers.format(usd * ratio * rate);
    const count = props.count ?? 1;
    function estimate(usd: number, quantity: number | undefined, unit: string) {
        if (!valid(usd * ratio * rate)) return rule + suffix;
        if (!valid(quantity) || !quantity || !valid(usd * quantity * ratio * rate)) return "公开价 " + money(usd) + "/" + unit + suffix;
        quote.amount = usd * quantity * ratio * rate;
        quote.currency = symbol;
        return "公开价预估 " + money(usd * quantity) + suffix;
    }

    const quantity = Number.isSafeInteger(count) && count > 0 ? count : undefined;
    if (row.billing_mode === "tiered_expr" || row.billing_expr) {
        // 保留引号内的空格，不能把不同的用量字段或分辨率合并。
        const expr = (row.billing_expr || "").replace(/"[^"\\]*"|\s+/g, (part) => part.trim()).replace(/^v1:/, "");
        const fixed = expr.match(/^(image_count\*)?tier\("[^"\\]*",fixed\((\d+(?:\.\d+)?)\)\)(\*image_count)?$/);
        if (fixed && !(fixed[1] && fixed[3]) && props.kind !== "video") {
            if (fixed[1] || fixed[3]) return props.kind === "image" ? estimate(Number(fixed[2]), quantity, "张") : rule + suffix;
            return estimate(Number(fixed[2]), count === 1 ? 1 : undefined, "次");
        }
        const task = taskRate(expr, row.billing_usage_schema || {}, props);
        if (valid(task)) {
            if (props.kind === "image") return estimate(task, quantity, "张");
            return estimate(task, quantity && valid(props.seconds) ? quantity * props.seconds : undefined, "秒");
        }
        return rule + suffix;
    }
    if (row.billing_mode && row.billing_mode !== "ratio") return rule + suffix;
    if (row.quota_type === 1 && valid(row.model_price)) {
        // 视频适配器还可按时长、尺寸添加倍率，公开的 model_price 只能作为基础价。
        if (props.kind === "video" || props.model.startsWith("dall-e")) return "公开基础价 " + money(row.model_price) + (props.kind === "image" ? "/张" : "/次") + suffix;
        return estimate(row.model_price, quantity, props.kind === "image" ? "张" : "次");
    }
    if (row.quota_type === 0 && props.kind !== "video" && valid(row.model_ratio) && valid(row.completion_ratio)) {
        const input = row.model_ratio * 2;
        if (valid(input * row.completion_ratio * rate * ratio)) return "公开价 输入 " + money(input) + " / 输出 " + money(input * row.completion_ratio) + " 每百万 Token" + suffix;
    }
    return rule + suffix;
}

export function summarizeQuotes(quotes: StudioQuote[]) {
    const known = quotes.filter((q) => q.amount !== undefined && q.currency);
    const currencies = new Set(known.map((q) => q.currency));
    const unknown = quotes.length - known.length;
    const sum = known.reduce((total, q) => total + q.amount!, 0);
    const total = currencies.size === 1 && valid(sum) ? known[0].currency + numbers.format(sum) : undefined;
    return { total, unknown, mixed: currencies.size > 1 };
}
