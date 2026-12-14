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
/*
 * Group geometry helpers adapted from basketikun/infinite-canvas
 * (packages/shared/src/canvas/ops/groups.ts), licensed under the MIT License:
 * Copyright (c) 2026 basketikun
 */
import type {
  CanvasGroupColor,
  CanvasPersistedEdge,
  CanvasPersistedNode,
} from '../types'

/** Counter-scale cap applied to `--cs-inv-zoom` when viewport zoom <= ~45%. */
export const MAX_HANDLE_INV_ZOOM = 2.2

/** Base screen-space diameter of `.cs-handle::before` circular `(+)` button. */
export const HANDLE_DIAMETER_PX = 24

/**
 * Base screen-space distance from card edge to `(+)` circle center
 * (`12px` radius + `13px` breathing clearance ≈ `1.04 * diameter`, matching Jimeng).
 * Keep in sync with `.cs-handle::before` in `canvas-studio.css`.
 */
export const HANDLE_CENTER_OFFSET_PX = 25

/** Base screen-space outer rim distance of `(+)` circle from card edge (`37px`). */
export const HANDLE_OUTER_RIM_PX =
  HANDLE_CENTER_OFFSET_PX + HANDLE_DIAMETER_PX / 2

/**
 * Maximum flow-space clearance occupied by `.cs-node-title` above a card:
 * `(4px gap + 24px label height) * 2.2 max --cs-inv-zoom = 61.6px` -> 64px.
 */
export const CARD_TITLE_FLOW_CLEARANCE = 64

/**
 * Horizontal gap between tiled cards in grid/row arrangements (Jimeng 1:1:1 gutter rule).
 * Equals `2 * HANDLE_CENTER_OFFSET_PX * MAX_HANDLE_INV_ZOOM = 110px` so the external
 * circular `(+)` handle sits dead-center with equal breathing room on both sides
 * (`28.6px : 52.8px : 28.6px`, i.e. `0.54D : 1.0D : 0.54D`) at minimum zoom (`<= 45%`)
 * and stays cleanly beside its own card (`13px`) when zoomed in.
 */
export const CARD_TILE_COL_GAP = Math.round(
  2 * HANDLE_CENTER_OFFSET_PX * MAX_HANDLE_INV_ZOOM
)

/** Vertical gap between tiled/stacked card rows so lower titles never overlap upper cards at any zoom. */
export const CARD_TILE_ROW_GAP = CARD_TITLE_FLOW_CLEARANCE + 12

/**
 * Horizontal left/right inner padding inside a group frame around its member cards.
 * Mirrors `CARD_TILE_COL_GAP` (`110px`) so outer edge cards' `(+)` handles stay
 * dead-center strictly inside the solid group border at every zoom level.
 */
export const GROUP_WRAP_SIDE_PADDING = CARD_TILE_COL_GAP

/** Outer bottom padding inside a group frame below its bottom-row cards. */
export const GROUP_WRAP_PADDING = 52

/**
 * Outer top padding inside a group frame. Because the group header pill sits
 * outside the top-left edge (`.cs-group-header`), this only clears row-1's
 * counter-scaled `.cs-node-title` (`64px`) plus compact top breathing room.
 */
export const GROUP_WRAP_TOP_PADDING = CARD_TITLE_FLOW_CLEARANCE + 12

export type RectBounds = {
  left: number
  top: number
  right: number
  bottom: number
}

function isFiniteNodeRect(node: CanvasPersistedNode): boolean {
  return (
    Number.isFinite(node.position.x) &&
    Number.isFinite(node.position.y) &&
    Number.isFinite(node.width) &&
    Number.isFinite(node.height) &&
    node.width >= 0 &&
    node.height >= 0
  )
}

export function computeNodeBounds(nodes: CanvasPersistedNode[]): RectBounds {
  let left = Number.POSITIVE_INFINITY
  let top = Number.POSITIVE_INFINITY
  let right = Number.NEGATIVE_INFINITY
  let bottom = Number.NEGATIVE_INFINITY
  let count = 0

  for (const node of nodes) {
    if (!isFiniteNodeRect(node)) continue
    count += 1
    if (node.position.x < left) left = node.position.x
    if (node.position.y < top) top = node.position.y
    const r = node.position.x + node.width
    const b = node.position.y + node.height
    if (r > right) right = r
    if (b > bottom) bottom = b
  }

  if (count === 0) {
    return { left: 0, top: 0, right: 0, bottom: 0 }
  }
  return { left, top, right, bottom }
}

function containsCenter(
  group: CanvasPersistedNode,
  node: CanvasPersistedNode
): boolean {
  if (!isFiniteNodeRect(group) || !isFiniteNodeRect(node)) return false
  const cx = node.position.x + node.width / 2
  const cy = node.position.y + node.height / 2
  return (
    cx >= group.position.x &&
    cx <= group.position.x + group.width &&
    cy >= group.position.y &&
    cy <= group.position.y + group.height
  )
}

export function getGroupWrapRect(members: CanvasPersistedNode[]): {
  x: number
  y: number
  width: number
  height: number
} {
  const validMembers = members.filter(isFiniteNodeRect)
  if (validMembers.length === 0) {
    return {
      x: 0,
      y: 0,
      width: GROUP_WRAP_SIDE_PADDING * 2,
      height: GROUP_WRAP_TOP_PADDING + GROUP_WRAP_PADDING,
    }
  }
  const bounds = computeNodeBounds(validMembers)
  return {
    x: bounds.left - GROUP_WRAP_SIDE_PADDING,
    y: bounds.top - GROUP_WRAP_TOP_PADDING,
    width: bounds.right - bounds.left + GROUP_WRAP_SIDE_PADDING * 2,
    height:
      bounds.bottom - bounds.top + GROUP_WRAP_TOP_PADDING + GROUP_WRAP_PADDING,
  }
}

const MARQUEE_ENCLOSE_TOLERANCE = 2

function isRectFullyEnclosed(
  outer: RectBounds,
  node: CanvasPersistedNode
): boolean {
  if (!isFiniteNodeRect(node)) return false
  return (
    outer.left <= node.position.x + MARQUEE_ENCLOSE_TOLERANCE &&
    outer.top <= node.position.y + MARQUEE_ENCLOSE_TOLERANCE &&
    outer.right >= node.position.x + node.width - MARQUEE_ENCLOSE_TOLERANCE &&
    outer.bottom >= node.position.y + node.height - MARQUEE_ENCLOSE_TOLERANCE
  )
}

/**
 * Filters a React Flow partial marquee selection so a group box is kept
 * selected only when the marquee rectangle fully encloses that group. Partial
 * overlap drops the group node so only touched member cards remain selected
 * (forming a temporary dashed multi-selection frame that moves independently).
 * When a group is fully enclosed, its redundant member IDs are omitted because
 * operations on the group already carry its members.
 */
export function filterMarqueeSelection(
  candidateIds: Iterable<string>,
  nodes: CanvasPersistedNode[],
  marqueeRect: RectBounds | null
): string[] {
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const ids = [...candidateIds]
  if (!marqueeRect) {
    return ids.filter((id) => byId.get(id)?.type !== 'group')
  }

  const enclosedGroupIds = new Set<string>()
  for (const id of ids) {
    const node = byId.get(id)
    if (node?.type === 'group' && isRectFullyEnclosed(marqueeRect, node)) {
      enclosedGroupIds.add(id)
    }
  }

  const result: string[] = []
  for (const id of ids) {
    const node = byId.get(id)
    if (!node) continue
    if (node.type === 'group') {
      if (enclosedGroupIds.has(id)) result.push(id)
      continue
    }
    if (node.data.groupId && enclosedGroupIds.has(node.data.groupId)) {
      continue
    }
    result.push(id)
  }
  return result
}

/**
 * Returns true when a multi-selection contains exactly one group box and only
 * cards that already belong to that group, so we avoid rendering a redundant
 * outer temporary frame over the group's own highlighted border.
 */
export function isSingleGroupOnlySelection(
  selectedNodes: CanvasPersistedNode[]
): boolean {
  let groupId: string | null = null
  for (const node of selectedNodes) {
    if (node.type === 'group') {
      if (groupId !== null) return false
      groupId = node.id
    }
  }
  if (!groupId) return false
  return selectedNodes.every(
    (node) => node.type === 'group' || node.data.groupId === groupId
  )
}

/**
 * Returns a single shared drop-target group only when every moved card's own
 * center point lands inside that group, preventing distant co-selected cards
 * from being pulled into an unrelated small frame.
 */
export function findGroupDropTarget(
  movedIds: Set<string>,
  nodes: CanvasPersistedNode[]
): CanvasPersistedNode | null {
  if (nodes.some((node) => movedIds.has(node.id) && node.type === 'group')) {
    return null
  }
  const moving = nodes.filter(
    (node) => movedIds.has(node.id) && node.type !== 'group'
  )
  if (moving.length === 0) return null

  for (let i = nodes.length - 1; i >= 0; i -= 1) {
    const candidate = nodes[i]
    if (
      !candidate ||
      candidate.type !== 'group' ||
      movedIds.has(candidate.id)
    ) {
      continue
    }
    if (moving.every((node) => containsCenter(candidate, node))) {
      return candidate
    }
  }
  return null
}

/**
 * Resolves the topmost target group ID independently for each moved non-group
 * card based solely on that card's own center point.
 */
export function assignGroupTargetsPerNode(
  movedIds: Set<string>,
  nodes: CanvasPersistedNode[]
): Map<string, string | undefined> {
  const targets = new Map<string, string | undefined>()
  if (nodes.some((node) => movedIds.has(node.id) && node.type === 'group')) {
    return targets
  }
  for (const node of nodes) {
    if (!movedIds.has(node.id) || node.type === 'group') continue
    targets.set(node.id, findContainingGroupId(node, nodes))
  }
  return targets
}

/**
 * Expands the specified group frame if any of its member cards extend outside
 * the padded interior. Never shrinks an already large enough group frame.
 */
export function expandGroupToFitMembers(
  nodes: CanvasPersistedNode[],
  groupId: string
): CanvasPersistedNode[] {
  const group = nodes.find(
    (node) => node.id === groupId && node.type === 'group'
  )
  if (!group) return nodes

  const members = nodes.filter(
    (node) =>
      node.type !== 'group' &&
      node.data.groupId === groupId &&
      isFiniteNodeRect(node)
  )
  if (members.length === 0) return nodes

  const wrap = getGroupWrapRect(members)
  const hasFiniteGroup = isFiniteNodeRect(group)
  const nextLeft = hasFiniteGroup ? Math.min(group.position.x, wrap.x) : wrap.x
  const nextTop = hasFiniteGroup ? Math.min(group.position.y, wrap.y) : wrap.y
  const nextRight = hasFiniteGroup
    ? Math.max(group.position.x + group.width, wrap.x + wrap.width)
    : wrap.x + wrap.width
  const nextBottom = hasFiniteGroup
    ? Math.max(group.position.y + group.height, wrap.y + wrap.height)
    : wrap.y + wrap.height
  const nextWidth = nextRight - nextLeft
  const nextHeight = nextBottom - nextTop

  if (
    hasFiniteGroup &&
    nextLeft === group.position.x &&
    nextTop === group.position.y &&
    nextWidth === group.width &&
    nextHeight === group.height
  ) {
    return nodes
  }

  return nodes.map((node) =>
    node.id === groupId
      ? {
          ...node,
          position: { x: nextLeft, y: nextTop },
          width: nextWidth,
          height: nextHeight,
        }
      : node
  )
}

/**
 * Assigns dragged cards to the target group. When the cards are bigger than the
 * group frame, expands the group cleanly around all members instead of clipping.
 */
export function snapNodesIntoGroup(
  movedIds: Set<string>,
  nodes: CanvasPersistedNode[],
  group: CanvasPersistedNode
): CanvasPersistedNode[] {
  const moving = nodes.filter(
    (node) => movedIds.has(node.id) && node.type !== 'group'
  )
  if (moving.length === 0 || !isFiniteNodeRect(group)) return nodes

  const bounds = computeNodeBounds(moving)
  const left = group.position.x + GROUP_WRAP_SIDE_PADDING
  const top = group.position.y + GROUP_WRAP_TOP_PADDING
  const right = group.position.x + group.width - GROUP_WRAP_SIDE_PADDING
  const bottom = group.position.y + group.height - GROUP_WRAP_PADDING

  const oversized =
    bounds.right - bounds.left > right - left ||
    bounds.bottom - bounds.top > bottom - top

  let grown: { x: number; y: number; right: number; bottom: number } | null =
    null
  if (oversized) {
    const existing = nodes.filter(
      (node) => node.data.groupId === group.id && !movedIds.has(node.id)
    )
    const wrap = getGroupWrapRect([...existing, ...moving])
    grown = {
      x: Math.min(group.position.x, wrap.x),
      y: Math.min(group.position.y, wrap.y),
      right: Math.max(group.position.x + group.width, wrap.x + wrap.width),
      bottom: Math.max(group.position.y + group.height, wrap.y + wrap.height),
    }
  }

  let dx = 0
  let dy = 0
  if (!oversized) {
    if (bounds.left < left) dx = left - bounds.left
    else if (bounds.right > right) dx = right - bounds.right

    if (bounds.top < top) dy = top - bounds.top
    else if (bounds.bottom > bottom) dy = bottom - bounds.bottom
  }

  return nodes.map((node) => {
    if (grown && node.id === group.id) {
      return {
        ...node,
        position: { x: grown.x, y: grown.y },
        width: grown.right - grown.x,
        height: grown.bottom - grown.y,
      }
    }
    if (!movedIds.has(node.id) || node.type === 'group') return node
    return {
      ...node,
      position: { x: node.position.x + dx, y: node.position.y + dy },
      data: { ...node.data, groupId: group.id },
    }
  })
}

export function findContainingGroupId(
  node: CanvasPersistedNode,
  nodes: CanvasPersistedNode[]
): string | undefined {
  for (let i = nodes.length - 1; i >= 0; i -= 1) {
    const candidate = nodes[i]
    if (
      candidate &&
      candidate.type === 'group' &&
      candidate.id !== node.id &&
      containsCenter(candidate, node)
    ) {
      return candidate.id
    }
  }
  return undefined
}

function selectedGroupIds(
  selectedIds: Set<string>,
  nodes: CanvasPersistedNode[]
): Set<string> {
  return new Set(
    nodes
      .filter((node) => selectedIds.has(node.id) && node.type === 'group')
      .map((node) => node.id)
  )
}

export function collectGroupMembers(
  selectedIds: Set<string>,
  nodes: CanvasPersistedNode[]
): CanvasPersistedNode[] {
  const groups = selectedGroupIds(selectedIds, nodes)
  return nodes.filter(
    (node) =>
      node.type !== 'group' &&
      (selectedIds.has(node.id) ||
        (node.data.groupId !== undefined && groups.has(node.data.groupId)))
  )
}

export function canGroupNodes(
  selectedIds: Set<string>,
  nodes: CanvasPersistedNode[]
): boolean {
  const members = collectGroupMembers(selectedIds, nodes)
  if (members.length < 2) return false
  const firstGroup = members[0]?.data.groupId
  return !firstGroup || members.some((node) => node.data.groupId !== firstGroup)
}

export function canUngroupNodes(
  selectedIds: Set<string>,
  nodes: CanvasPersistedNode[]
): boolean {
  return nodes.some(
    (node) =>
      selectedIds.has(node.id) &&
      (node.type === 'group' || Boolean(node.data.groupId))
  )
}

function findEmptyGroupIds(
  nodes: CanvasPersistedNode[],
  candidates: Set<string>
): Set<string> {
  const used = new Set<string>()
  for (const node of nodes) {
    if (node.type !== 'group' && node.data.groupId) {
      used.add(node.data.groupId)
    }
  }
  const empty = new Set<string>()
  for (const node of nodes) {
    if (
      node.type === 'group' &&
      candidates.has(node.id) &&
      !used.has(node.id)
    ) {
      empty.add(node.id)
    }
  }
  return empty
}

function stripRemoved(
  nodes: CanvasPersistedNode[],
  edges: CanvasPersistedEdge[],
  removedIds: Set<string>
): { nodes: CanvasPersistedNode[]; edges: CanvasPersistedEdge[] } {
  if (removedIds.size === 0) return { nodes, edges }
  return {
    nodes: nodes.filter((node) => !removedIds.has(node.id)),
    edges: edges.filter(
      (edge) => !removedIds.has(edge.source) && !removedIds.has(edge.target)
    ),
  }
}

export function buildGroupFromSelection(
  selectedIds: Set<string>,
  nodes: CanvasPersistedNode[],
  edges: CanvasPersistedEdge[],
  groupId: string,
  title: string,
  color: CanvasGroupColor = 'slate'
): {
  nodes: CanvasPersistedNode[]
  edges: CanvasPersistedEdge[]
  selectedIds: string[]
} | null {
  const members = collectGroupMembers(selectedIds, nodes)
  if (members.length < 2) return null

  const memberIds = new Set(members.map((node) => node.id))
  const previousGroupIds = new Set<string>()
  for (const member of members) {
    if (member.data.groupId) previousGroupIds.add(member.data.groupId)
  }
  const flattened = selectedGroupIds(selectedIds, nodes)
  const rect = getGroupWrapRect(members)

  const groupNode: CanvasPersistedNode = {
    id: groupId,
    type: 'group',
    position: { x: rect.x, y: rect.y },
    width: rect.width,
    height: rect.height,
    data: {
      kind: 'group',
      title,
      groupColor: color,
    },
  }

  const updated = nodes
    .filter((node) => !flattened.has(node.id))
    .map((node) =>
      memberIds.has(node.id)
        ? { ...node, data: { ...node.data, groupId } }
        : node
    )

  const insertAt = updated.findIndex((node) => memberIds.has(node.id))
  const withGroup =
    insertAt < 0
      ? [groupNode, ...updated]
      : [...updated.slice(0, insertAt), groupNode, ...updated.slice(insertAt)]

  const removed = new Set([
    ...flattened,
    ...findEmptyGroupIds(withGroup, previousGroupIds),
  ])
  const cleaned = stripRemoved(withGroup, edges, removed)
  return { ...cleaned, selectedIds: [groupId] }
}

export function ungroupSelection(
  selectedIds: Set<string>,
  nodes: CanvasPersistedNode[],
  edges: CanvasPersistedEdge[]
): {
  nodes: CanvasPersistedNode[]
  edges: CanvasPersistedEdge[]
  selectedIds: string[]
} | null {
  const flattened = selectedGroupIds(selectedIds, nodes)
  const hasGroupedChild = nodes.some(
    (node) => selectedIds.has(node.id) && Boolean(node.data.groupId)
  )
  if (flattened.size === 0 && !hasGroupedChild) return null

  const released = new Set<string>()
  const previousGroupIds = new Set<string>()

  const updated = nodes
    .filter((node) => !flattened.has(node.id))
    .map((node) => {
      const gid = node.data.groupId
      if (!gid) return node
      if (!flattened.has(gid) && !selectedIds.has(node.id)) return node
      released.add(node.id)
      previousGroupIds.add(gid)
      return { ...node, data: { ...node.data, groupId: undefined } }
    })

  const removed = new Set([
    ...flattened,
    ...findEmptyGroupIds(updated, previousGroupIds),
  ])
  const cleaned = stripRemoved(updated, edges, removed)
  return {
    ...cleaned,
    selectedIds: cleaned.nodes
      .filter((node) => selectedIds.has(node.id) || released.has(node.id))
      .map((node) => node.id),
  }
}
