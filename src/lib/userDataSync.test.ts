// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  enqueueSyncItem,
  flushSyncQueue,
  forgetDeletion,
  isDeletedLocally,
  reconcileDeletionTombstones,
  resetUserDataSyncQueue,
} from './userDataSync'
import { pushUserData } from './newApiUserData'

vi.mock('./newApiUserData', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./newApiUserData')>()
  return {
    ...actual,
    pullUserData: vi.fn(async () => []),
    pushUserData: vi.fn(async () => 0),
  }
})

const pushedItems = () => vi.mocked(pushUserData).mock.calls.flatMap(([items]) => items)

describe('user data sync tombstones', () => {
  beforeEach(() => {
    resetUserDataSyncQueue()
    vi.mocked(pushUserData).mockReset().mockResolvedValue(0)
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('remembers a task deletion locally and pushes a tombstone', async () => {
    enqueueSyncItem({ kind: 'task', itemId: 'task-1', payload: null, updatedAt: 1, deleted: true })
    expect(isDeletedLocally('task', 'task-1')).toBe(true)

    await flushSyncQueue()

    expect(pushedItems()).toEqual([
      expect.objectContaining({ kind: 'task', itemId: 'task-1', deleted: true }),
    ])
  })

  it('survives a module reload (page refresh) by reading tombstones from localStorage', async () => {
    enqueueSyncItem({ kind: 'task', itemId: 'task-2', payload: null, updatedAt: 1, deleted: true })
    // 模拟页面重载：模块重新初始化，内存队列丢失，但 localStorage 里的墓碑还在。
    vi.resetModules()
    const reloaded = await import('./userDataSync')
    expect(reloaded.isDeletedLocally('task', 'task-2')).toBe(true)
  })

  it('ignores late non-deleted writes for an already deleted item', async () => {
    enqueueSyncItem({ kind: 'task', itemId: 'task-3', payload: null, updatedAt: 1, deleted: true })
    // 删除后残留的收尾回调不应把记录重新推回主站。
    enqueueSyncItem({ kind: 'task', itemId: 'task-3', payload: { id: 'task-3' }, updatedAt: 2 })

    await flushSyncQueue()

    const taskPushes = pushedItems().filter((item) => item.kind === 'task' && item.itemId === 'task-3')
    expect(taskPushes).toHaveLength(1)
    expect(taskPushes[0].deleted).toBe(true)
  })

  it('clears a tombstone once the server no longer returns the item', () => {
    enqueueSyncItem({ kind: 'task', itemId: 'task-4', payload: null, updatedAt: 1, deleted: true })
    reconcileDeletionTombstones([])
    expect(isDeletedLocally('task', 'task-4')).toBe(false)
  })

  it('re-queues the tombstone when the server still returns the item', async () => {
    enqueueSyncItem({ kind: 'task', itemId: 'task-5', payload: null, updatedAt: 1, deleted: true })
    await flushSyncQueue()
    vi.mocked(pushUserData).mockClear()

    // 主站仍返回该任务 → 说明之前没推上去，应补推且墓碑保留。
    reconcileDeletionTombstones([{ kind: 'task', itemId: 'task-5', payload: { id: 'task-5' }, updatedAt: 9 }])
    expect(isDeletedLocally('task', 'task-5')).toBe(true)

    await flushSyncQueue()
    expect(pushedItems()).toEqual([
      expect.objectContaining({ kind: 'task', itemId: 'task-5', deleted: true }),
    ])
  })

  it('lets an explicitly restored task sync again after forgetDeletion', async () => {
    enqueueSyncItem({ kind: 'task', itemId: 'task-6', payload: null, updatedAt: 1, deleted: true })
    forgetDeletion('task', 'task-6')
    expect(isDeletedLocally('task', 'task-6')).toBe(false)

    // 撤销墓碑后，正常写入应恢复推送。
    enqueueSyncItem({ kind: 'task', itemId: 'task-6', payload: { id: 'task-6' }, updatedAt: 2 })
    await flushSyncQueue()
    expect(pushedItems()).toEqual([
      { kind: 'task', itemId: 'task-6', payload: { id: 'task-6' }, updatedAt: 2 },
    ])
  })
})
