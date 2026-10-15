// 把本地变更排进队列、防抖后批量推给主站。
//
// 与 newApiUserData 的分工：这一层只管「攒 + 推」，不做网络细节；拉取与合并
// 由 store 的初始化流程负责。所有失败都在 newApiUserData 里被静默吞掉，
// 这里不需要处理错误。

import { pushUserData, pullUserData, type PlaygroundSyncItem } from './newApiUserData'

export { pullUserData }
export type { PlaygroundSyncItem }

// 同一 (kind, itemId) 只保留最后一次变更。
let pending = new Map<string, PlaygroundSyncItem>()
let flushTimer: ReturnType<typeof setTimeout> | null = null
// 拉取写回本地期间抑制回推，否则「拉下来 → 写本地 → 又推上去」会来回打转。
let suppressed = false

const PUSH_DEBOUNCE_MS = 2500

// 本地删除墓碑：删除是用户的明确意图，不能因为网络时序丢失——推送还没到防抖时间
// 页面就重载、或推送失败进入冷却，都会让主站那条记录仍是未删除，下次拉取又被补回来。
// 所以把「已本地删除」的 id 持久化：合并时跳过它们，启动时补推，推送成功后再清理。
const TOMBSTONE_STORAGE_KEY = 'gpt-image-playground.pending-deletions'
// 墓碑长期推不上去时的上限，避免 localStorage 无限增长。
const MAX_TOMBSTONES = 1000

type TombstoneKind = 'task' | 'favorite'
type Tombstones = Record<TombstoneKind, string[]>

const emptyTombstones = (): Tombstones => ({ task: [], favorite: [] })

const readTombstones = (): Tombstones => {
  if (typeof localStorage === 'undefined') return emptyTombstones()
  try {
    const raw = localStorage.getItem(TOMBSTONE_STORAGE_KEY)
    if (!raw) return emptyTombstones()
    const parsed = JSON.parse(raw) as Partial<Tombstones> | null
    return {
      task: Array.isArray(parsed?.task) ? parsed!.task.filter((id) => typeof id === 'string') : [],
      favorite: Array.isArray(parsed?.favorite) ? parsed!.favorite.filter((id) => typeof id === 'string') : [],
    }
  } catch {
    return emptyTombstones()
  }
}

let tombstones: Tombstones = readTombstones()

const writeTombstones = () => {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(TOMBSTONE_STORAGE_KEY, JSON.stringify(tombstones))
  } catch {
    // localStorage 不可用（隐私模式/配额满）时退化为仅内存墓碑。
  }
}

const keyOf = (kind: string, itemId: string) => `${kind}:${itemId}`

/** 某条记录是否已被本机删除（合并时据此跳过，避免复活）。 */
export const isDeletedLocally = (kind: TombstoneKind, itemId: string) =>
  tombstones[kind].includes(itemId)

const rememberDeletion = (kind: TombstoneKind, itemId: string) => {
  if (tombstones[kind].includes(itemId)) return
  tombstones[kind].push(itemId)
  if (tombstones[kind].length > MAX_TOMBSTONES) {
    tombstones[kind] = tombstones[kind].slice(-MAX_TOMBSTONES)
  }
  writeTombstones()
}

/**
 * 撤销一条删除墓碑。仅用于「删除后又刻意恢复」的场景（如从备份导入同一个任务），
 * 否则该 id 会被永久挡住，既补不回来也推不上去。
 */
export const forgetDeletion = (kind: TombstoneKind, itemId: string) => {
  const index = tombstones[kind].indexOf(itemId)
  if (index < 0) return
  tombstones[kind].splice(index, 1)
  writeTombstones()
}

const scheduleFlush = () => {
  if (flushTimer) return
  flushTimer = setTimeout(() => {
    flushTimer = null
    void flushSyncQueue()
  }, PUSH_DEBOUNCE_MS)
}

export const enqueueSyncItem = (item: PlaygroundSyncItem) => {
  if (suppressed) return
  if (item.deleted) {
    rememberDeletion(item.kind, item.itemId)
  } else if (isDeletedLocally(item.kind, item.itemId)) {
    // 删除后残留的迟到写入（如收尾回调）不能把记录重新推回主站，否则会和墓碑打架。
    return
  }
  pending.set(keyOf(item.kind, item.itemId), item)
  scheduleFlush()
}

/** 立即推送队列里的全部变更（用于页面卸载等需要尽快落盘的场景）。 */
export const flushSyncQueue = async () => {
  if (flushTimer) {
    clearTimeout(flushTimer)
    flushTimer = null
  }
  if (pending.size === 0) return
  const items = Array.from(pending.values())
  pending = new Map()
  await pushUserData(items)
}

/**
 * 用一次成功拉取的结果核对本地删除墓碑：
 * - 主站已不再返回该条目 → 删除已生效，清掉墓碑；
 * - 主站仍返回 → 之前没推上去，重新排队补推（同时墓碑继续拦住复活）。
 * 只在拉取成功（items 非 null）时调用，失败时保留墓碑等待下次。
 */
export const reconcileDeletionTombstones = (items: PlaygroundSyncItem[]) => {
  const remoteKeys = new Set(items.map((item) => keyOf(item.kind, item.itemId)))
  let changed = false
  const stale: PlaygroundSyncItem[] = []
  for (const kind of ['task', 'favorite'] as const) {
    const kept = tombstones[kind].filter((itemId) => {
      if (!remoteKeys.has(keyOf(kind, itemId))) return false
      // 主站还留着 → 需要补推
      stale.push({ kind, itemId, payload: null, updatedAt: Date.now(), deleted: true })
      return true
    })
    if (kept.length !== tombstones[kind].length) {
      tombstones[kind] = kept
      changed = true
    }
  }
  if (changed) writeTombstones()
  // 补推放在抑制窗口之外，走正常的入队/防抖路径。
  for (const item of stale) {
    pending.set(keyOf(item.kind, item.itemId), item)
  }
  if (stale.length > 0) scheduleFlush()
}

// 页面被隐藏/卸载时立即冲刷，避免「刚删完就重进」丢掉还没到防抖时间的墓碑。
// 用 visibilitychange + pagehide：异步 fetch 在 beforeunload 里通常已来不及。
let flushOnHideInstalled = false

export const installUserDataSyncFlushOnHide = () => {
  if (flushOnHideInstalled || typeof document === 'undefined') return
  flushOnHideInstalled = true
  const flush = () => { void flushSyncQueue() }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush()
  })
  window.addEventListener('pagehide', flush)
}

/** 在回调期间抑制变更入队。 */
export const withSyncSuppressed = async <T>(fn: () => Promise<T>): Promise<T> => {
  suppressed = true
  try {
    return await fn()
  } finally {
    suppressed = false
  }
}

/** 测试用：清空内存与持久化状态。 */
export const resetUserDataSyncQueue = () => {
  pending = new Map()
  if (flushTimer) {
    clearTimeout(flushTimer)
    flushTimer = null
  }
  tombstones = emptyTombstones()
  writeTombstones()
}
