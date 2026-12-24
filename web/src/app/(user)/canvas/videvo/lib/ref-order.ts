/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
// Adapted for infinite-canvas, 2026-12-15.
import type {
  CanvasPersistedEdge,
} from '../types'

export function buildCanvasRefKey(
  sourceKind: 'edge' | 'inline',
  refId: string
): string {
  return `${sourceKind}:${refId}`
}

/**
 * Removes stale `edge:<id>` / `inline:<id>` keys from `refOrder` that no longer
 * match any active incoming reference edge or inline reference on `targetNodeId`.
 * Returns `undefined` when no valid keys remain so persisted documents stay compact.
 */
export function pruneNodeRefOrder(
  refOrder: ReadonlyArray<string> | undefined,
  targetNodeId: string,
  inlineRefs: ReadonlyArray<{ id: string }> | undefined,
  edges: ReadonlyArray<CanvasPersistedEdge>
): string[] | undefined {
  if (!refOrder || refOrder.length === 0) return undefined
  const activeKeys = new Set<string>()
  for (const edge of edges) {
    if (
      edge.target === targetNodeId &&
      edge.role !== 'continuation' &&
      edge.role !== 'prompt'
    ) {
      activeKeys.add(buildCanvasRefKey('edge', edge.id))
    }
  }
  for (const ref of inlineRefs ?? []) {
    activeKeys.add(buildCanvasRefKey('inline', ref.id))
  }
  const seen = new Set<string>()
  const pruned: string[] = []
  for (const key of refOrder) {
    if (!key || seen.has(key) || !activeKeys.has(key)) continue
    seen.add(key)
    pruned.push(key)
  }
  return pruned.length > 0 ? pruned : undefined
}

/**
 * Applies a persisted `refOrder` (`edge:<edgeId>` / `inline:<refId>`) while
 * preserving the original relative order of any entries not listed in `refOrder`.
 */
export function orderCanvasRefEntries<T>(
  entries: ReadonlyArray<T>,
  getKey: (entry: T) => string,
  refOrder?: ReadonlyArray<string>
): T[] {
  if (!refOrder || refOrder.length === 0 || entries.length <= 1) {
    return [...entries]
  }
  const rank = new Map<string, number>()
  for (let i = 0; i < refOrder.length; i += 1) {
    const key = refOrder[i]
    if (key && !rank.has(key)) {
      rank.set(key, i)
    }
  }
  return entries
    .map((entry, idx) => ({
      entry,
      idx,
      order: rank.get(getKey(entry)) ?? Number.POSITIVE_INFINITY,
    }))
    .sort((a, b) => (a.order !== b.order ? a.order - b.order : a.idx - b.idx))
    .map((wrapped) => wrapped.entry)
}

export function reorderListByIndex<T>(
  items: ReadonlyArray<T>,
  fromIndex: number,
  toIndex: number
): T[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length
  ) {
    return [...items]
  }
  const next = [...items]
  const [moved] = next.splice(fromIndex, 1)
  if (moved === undefined) return [...items]
  next.splice(toIndex, 0, moved)
  return next
}
