// 同源读取外层 new-api 站点当前账号的令牌。画布以同源 iframe 嵌在 new-api 内，
// 而 new-api 的刷新 cookie 只作用在 /api/user/auth，所以先换一次 dashboard
// access token，再用它调令牌接口。
// 这里不能用 apiGet/apiPost：那会给地址加上画布的 basePath，请求会打到画布
// 应用自己的后端而不是 new-api。

export type NewApiToken = {
    id: number;
    name: string;
    // 只读展示用：令牌所属分组。
    group: string;
    // 令牌原文密钥（含 sk- 前缀），选择后直接写入渠道。
    key: string;
};

type DashboardAccess = {
    accessToken: string;
    expiresAt: number;
};

let cachedAccess: DashboardAccess | null = null;

export class NewApiAuthError extends Error {
    constructor() {
        super("未检测到 new-api 登录态，请先在该站点登录后重试");
        this.name = "NewApiAuthError";
    }
}

async function readPayload(response: Response) {
    return (await response.json().catch(() => null)) as { success?: boolean; message?: string; data?: unknown } | null;
}

async function refreshAccessToken(): Promise<DashboardAccess> {
    const response = await fetch("/api/user/auth/refresh", { method: "POST", credentials: "include" });
    if (response.status === 401 || response.status === 403) throw new NewApiAuthError();
    const payload = await readPayload(response);
    const data = payload?.data as { access_token?: string; access_expires_at?: number } | undefined;
    if (!response.ok || !payload?.success || !data?.access_token) {
        throw new Error(payload?.message || `读取 new-api 登录态失败（${response.status}）`);
    }
    return {
        accessToken: data.access_token,
        expiresAt: data.access_expires_at ? data.access_expires_at * 1000 : Date.now() + 10 * 60 * 1000,
    };
}

async function currentAccessToken() {
    if (cachedAccess && cachedAccess.expiresAt > Date.now() + 30 * 1000) return cachedAccess.accessToken;
    cachedAccess = await refreshAccessToken();
    return cachedAccess.accessToken;
}

async function requestWithAccess<T>(path: string, init: RequestInit = {}) {
    const accessToken = await currentAccessToken();
    const response = await fetch(path, {
        ...init,
        credentials: "include",
        headers: { Authorization: `Bearer ${accessToken}`, ...(init.headers || {}) },
    });
    if (response.status === 401 || response.status === 403) {
        cachedAccess = null;
        throw new NewApiAuthError();
    }
    const payload = await readPayload(response);
    if (!response.ok || !payload?.success) throw new Error(payload?.message || `请求失败（${response.status}）`);
    return payload.data as T;
}

function normalizeTokenKey(value: unknown) {
    const key = typeof value === "string" ? value.trim() : "";
    if (!key) return "";
    return key.startsWith("sk-") ? key : `sk-${key}`;
}

// 只保留启用中的令牌：其余状态的令牌调用中转会被拒。单页上限 100，分页拉全。
async function fetchEnabledTokens() {
    const tokens: Array<Omit<NewApiToken, "key">> = [];
    for (let page = 1; page <= 10; page++) {
        const data = await requestWithAccess<{ items?: Array<Record<string, unknown>>; total?: number }>(`/api/token/?p=${page}&size=100`);
        const items = data?.items || [];
        for (const item of items) {
            if (Number(item.status) !== 1) continue;
            tokens.push({
                id: Number(item.id),
                name: String(item.name || `令牌 #${item.id}`),
                group: String(item.group || ""),
            });
        }
        if (items.length < 100 || tokens.length >= Number(data?.total ?? tokens.length)) break;
    }
    return tokens;
}

// 列表里要直接展示密钥原文，所以一次性取回（单次上限 100 个）。该接口有频率限制，
// 只在用户展开选择列表时调用。
async function fetchTokenKeys(ids: number[]) {
    if (ids.length === 0) return {} as Record<string, string>;
    const data = await requestWithAccess<{ keys?: Record<string, string> }>("/api/token/batch/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
    });
    return data?.keys || {};
}

export async function fetchNewApiTokens(): Promise<NewApiToken[]> {
    const tokens = await fetchEnabledTokens();
    if (tokens.length === 0) return [];
    const keys = await fetchTokenKeys(tokens.map((token) => token.id));
    return tokens.map((token) => ({ ...token, key: normalizeTokenKey(keys[String(token.id)]) }));
}
