// new-api 站点集成：令牌 / 分组 / 模型数据源。
// 本应用以同源 iframe 嵌在 new-api 站点内，认证方式为：
// 1. 用刷新 cookie 调 POST /api/user/auth/refresh 换取 15 分钟 dashboard JWT；
// 2. 之后的所有面板请求带 Authorization: Bearer 头；
// 3. 401 时重新刷新一次即可，无需任何额外凭据。

export interface NewApiToken {
  id: number
  name: string
  status: number
  group: string
  autoGroups: string[]
}

export interface NewApiSnapshot {
  userGroup: string
  tokens: NewApiToken[]
  // 分组代码 -> 显示名与倍率
  groups: Record<string, { ratio: number | string, desc: string }>
}

// 未登录（刷新 cookie 不存在或无效）与其余错误分开，便于 UI 提示"请先登录"。
export class NewApiAuthError extends Error {
  constructor() {
    super('未登录或登录已过期')
    this.name = 'NewApiAuthError'
  }
}

// 下拉里的“手动输入”占位值：不是真实令牌，选中即交回给用户自己填写密钥。
export const NEW_API_MANUAL_TOKEN = '__manual_token__'

interface DashboardSession {
  accessToken: string
  userGroup: string
}

let cachedSession: { session: DashboardSession, expiresAt: number } | null = null
let sessionPromise: Promise<DashboardSession> | null = null

const requestDashboard = async <T>(session: DashboardSession, path: string, init: RequestInit = {}): Promise<T> => {
  const response = await fetch(path, {
    ...init,
    headers: {
      Authorization: `Bearer ${session.accessToken}`,
      ...(init.headers ?? {}),
    },
  })
  const payload = await response.json().catch(() => null) as { success?: boolean, message?: string, data?: T } | null
  if (response.status === 401) throw new NewApiAuthError()
  if (!response.ok || !payload?.success) {
    throw new Error(payload?.message || `请求失败（${response.status}）`)
  }
  return payload.data as T
}

const refreshSession = async (): Promise<DashboardSession> => {
  const response = await fetch('/api/user/auth/refresh', { method: 'POST', credentials: 'include' })
  const payload = await response.json().catch(() => null) as {
    success?: boolean
    message?: string
    data?: { access_token?: string, access_expires_at?: number, user?: { group?: string } }
  } | null
  if (!response.ok || !payload?.success || !payload.data?.access_token) {
    if (response.status === 401 || response.status === 403) throw new NewApiAuthError()
    throw new Error(payload?.message || `刷新登录态失败（${response.status}）`)
  }
  const expiresAt = payload.data.access_expires_at
    ? payload.data.access_expires_at * 1000
    : Date.now() + 14 * 60 * 1000
  return {
    accessToken: payload.data.access_token,
    userGroup: payload.data.user?.group ?? '',
  }
}

// 拿可用的 Bearer token；并发调用共享同一次刷新。
export const ensureDashboardSession = async (): Promise<DashboardSession> => {
  if (cachedSession && cachedSession.expiresAt > Date.now() + 60 * 1000) return cachedSession.session
  if (!sessionPromise) {
    sessionPromise = (async () => {
      const session = await refreshSession()
      cachedSession = { session, expiresAt: Date.now() + 14 * 60 * 1000 }
      return session
    })().finally(() => {
      sessionPromise = null
    })
  }
  return sessionPromise
}

const invalidateSession = () => {
  cachedSession = null
}

// 供同源面板接口复用：带 401 自动重刷一次的 dashboard 请求。
export const requestDashboardWithRefresh = async <T>(path: string, init: RequestInit = {}): Promise<T> => {  const session = await ensureDashboardSession()
  try {
    return await requestDashboard<T>(session, path, init)
  } catch (err) {
    if (err instanceof NewApiAuthError) {
      invalidateSession()
      const retrySession = await ensureDashboardSession()
      return await requestDashboard<T>(retrySession, path, init)
    }
    throw err
  }
}

// 令牌分组为空 = 跟随用户分组；"auto" = 自动分组模式。
export const resolveTokenGroup = (token: NewApiToken, userGroup: string) => {
  if (token.group === 'auto') return 'auto'
  return token.group || userGroup
}

export const describeGroup = (group: string, userGroup: string, groups: NewApiSnapshot['groups']) => {
  if (group === 'auto') return groups.auto?.desc || '自动分组'
  return groups[group]?.desc || group || userGroup
}

export const buildTokenLabel = (token: NewApiToken, userGroup: string, groups: NewApiSnapshot['groups']) => {
  const groupLabel = describeGroup(resolveTokenGroup(token, userGroup), userGroup, groups)
  return `${token.name}（${groupLabel}）`
}

// 令牌列表按页拉全（单页上限 100），过滤出启用状态的令牌。
const fetchAllTokens = async (session: DashboardSession): Promise<NewApiToken[]> => {
  const tokens: NewApiToken[] = []
  const pageSize = 100
  for (let page = 1; page <= 10; page++) {
    const data = await requestDashboard<{ items?: Array<Record<string, unknown>>, total?: number }>(
      session,
      `/api/token/?p=${page}&size=${pageSize}`,
    )
    const items = data.items ?? []
    for (const item of items) {
      tokens.push({
        id: Number(item.id),
        name: String(item.name ?? `令牌 #${item.id}`),
        status: Number(item.status ?? 1),
        group: String(item.group ?? ''),
        autoGroups: Array.isArray(item.auto_groups) ? item.auto_groups.map(String) : [],
      })
    }
    const total = Number(data.total ?? tokens.length)
    if (items.length < pageSize || tokens.length >= total) break
  }
  return tokens
}

// 拉取登录用户的令牌、分组映射与用户分组。分组接口失败不阻塞令牌选择（显示名退化为分组代码）。
export const fetchNewApiSnapshot = async (): Promise<NewApiSnapshot> => {
  const session = await ensureDashboardSession()
  const [tokensResult, groupsResult] = await Promise.allSettled([
    fetchAllTokens(session),
    requestDashboard<Record<string, { ratio: number | string, desc: string }>>(session, '/api/user/self/groups'),
  ])
  if (tokensResult.status === 'rejected') throw tokensResult.reason
  return {
    userGroup: session.userGroup,
    tokens: tokensResult.value,
    groups: groupsResult.status === 'fulfilled' ? groupsResult.value : {},
  }
}

// 指定分组的可用模型。new-api 的分组模型接口返回全量模型，
// 这里尽力用定价接口的生图端点类型过滤出图像模型；过滤结果为空或定价不可用时回退全量列表。
export const fetchGroupImageModels = async (group: string): Promise<string[]> => {
  const models = await requestDashboardWithRefresh<string[]>('/api/user/models' + (group ? `?group=${encodeURIComponent(group)}` : ''))
  if (!Array.isArray(models) || models.length === 0) return []
  try {
    const pricing = await requestDashboardWithRefresh<{ models?: Array<{ model_name?: string, supported_endpoint_types?: string[] }> }>('/api/pricing')
    const imageCapable = new Set(
      (pricing.models ?? [])
        .filter((model) => (model.supported_endpoint_types ?? []).includes('image_generation'))
        .map((model) => model.model_name)
        .filter(Boolean),
    )
    const filtered = models.filter((model) => imageCapable.has(model))
    if (filtered.length > 0) return filtered
  } catch {
    // 定价接口不可用时直接返回全量模型
  }
  return models
}

// 取令牌的原文密钥（new-api 存储不含 sk- 前缀，这里补上）。该接口有频率限制，仅在用户主动选择时调用。
export const fetchTokenRawKey = async (tokenId: number): Promise<string> => {
  const data = await requestDashboardWithRefresh<{ key?: string }>(`/api/token/${tokenId}/key`, { method: 'POST' })
  const key = data.key ?? ''
  if (!key) throw new Error('未能获取令牌密钥')
  return key.startsWith('sk-') ? key : `sk-${key}`
}
