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

const keyOf = (kind: string, itemId: string) => `${kind}:${itemId}`

const scheduleFlush = () => {
  if (flushTimer) return
  flushTimer = setTimeout(() => {
    flushTimer = null
    void flushSyncQueue()
  }, PUSH_DEBOUNCE_MS)
}

export const enqueueSyncItem = (item: PlaygroundSyncItem) => {
  if (suppressed) return
  pending.set(keyOf(item.kind, item.itemId), item)
  scheduleFlush()
}

/** 立即推送队列里的全部变更（用于页面卸载等需要尽快落盘的场景）。 */
export const flushSyncQueue = async () => {
  if (pending.size === 0) return
  const items = Array.from(pending.values())
  pending = new Map()
  await pushUserData(items)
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
