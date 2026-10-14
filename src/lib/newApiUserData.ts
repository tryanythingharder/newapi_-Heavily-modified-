// 图像工场与主站之间的「收藏夹 + 任务记录」元数据同步。
//
// 只同步元数据，**不含图片本体**：图片仍留在浏览器本地（IndexedDB），换设备后
// 历史里能看到记录但看不到图（UI 用占位处理）。
//
// 静默降级是硬要求：主站关闭该功能（接口 404）或网络失败时，一律退化为纯本地
// 行为，不弹错、不阻塞生成。同步只是增强，不能成为新的故障点。

import { NewApiAuthError, requestDashboardWithRefresh } from './newApiConfig'

export type PlaygroundSyncKind = 'favorite' | 'task'

export interface PlaygroundSyncItem {
  kind: PlaygroundSyncKind
  itemId: string
  payload: unknown
  updatedAt: number
  deleted?: boolean
}

const SYNC_PATH = '/api/image_playground/user-data'
// 与主站 controller 的 playgroundSyncMaxItemsPerRequest 保持一致。
const MAX_ITEMS_PER_REQUEST = 500
// 失败后的冷却时间：主站未部署或临时故障时避免每次操作都打一次请求。
const RETRY_COOLDOWN_MS = 5 * 60 * 1000

let nextAttemptAt = 0

const inCooldown = () => Date.now() < nextAttemptAt

const startCooldown = () => {
  nextAttemptAt = Date.now() + RETRY_COOLDOWN_MS
}

/** 测试/账号切换时重置冷却状态。 */
export const resetUserDataSyncState = () => {
  nextAttemptAt = 0
}

const parseItem = (raw: unknown): PlaygroundSyncItem | null => {
  if (!raw || typeof raw !== 'object') return null
  const record = raw as Record<string, unknown>
  const kind = record.kind
  const itemId = record.itemId
  if (kind !== 'favorite' && kind !== 'task') return null
  if (typeof itemId !== 'string' || itemId === '') return null
  return {
    kind,
    itemId,
    payload: record.payload,
    updatedAt: Number(record.updatedAt ?? 0),
    deleted: false,
  }
}

/**
 * 拉取当前用户的全部同步条目。
 * 未登录（NewApiAuthError）返回 null 但不进入冷却——登录后应立即可用；
 * 其余失败返回 null 并进入冷却，调用方据此退化为纯本地。
 */
export const pullUserData = async (): Promise<PlaygroundSyncItem[] | null> => {
  if (inCooldown()) return null
  try {
    const data = await requestDashboardWithRefresh<{ items?: unknown[] }>(SYNC_PATH)
    const items = Array.isArray(data?.items) ? data.items : []
    return items.map(parseItem).filter((item): item is PlaygroundSyncItem => item !== null)
  } catch (err) {
    if (!(err instanceof NewApiAuthError)) startCooldown()
    return null
  }
}

/**
 * 推送发生变化的条目（新增/修改/删除）。返回主站实际写入的条数。
 * 失败时返回已写入的部分并进入冷却，调用方不需要处理错误。
 */
export const pushUserData = async (items: PlaygroundSyncItem[]): Promise<number> => {
  if (items.length === 0 || inCooldown()) return 0
  let saved = 0
  try {
    for (let offset = 0; offset < items.length; offset += MAX_ITEMS_PER_REQUEST) {
      const chunk = items.slice(offset, offset + MAX_ITEMS_PER_REQUEST)
      const data = await requestDashboardWithRefresh<{ saved?: number }>(SYNC_PATH, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: chunk }),
      })
      saved += Number(data?.saved ?? 0)
    }
    return saved
  } catch (err) {
    if (!(err instanceof NewApiAuthError)) startCooldown()
    return saved
  }
}
