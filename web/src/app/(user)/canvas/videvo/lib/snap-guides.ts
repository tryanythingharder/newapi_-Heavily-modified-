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
import type { CanvasPersistedNode } from '../types'
import {
  HANDLE_CENTER_OFFSET_PX,
  MAX_HANDLE_INV_ZOOM,
} from './group-geometry'

export const DEFAULT_SNAP_SCREEN_PX = 6
const ALIGN_TOLERANCE = 0.5
const MAX_GUIDES_PER_AXIS = 3

/**
 * Converts a constant screen-pixel snap distance into flow-space units so
 * dragging feels consistent when zoomed in or out.
 */
export function snapThresholdForZoom(
  zoom: number,
  screenPx = DEFAULT_SNAP_SCREEN_PX
): number {
  if (!Number.isFinite(screenPx) || screenPx < 0) return 0
  const safeZoom = Number.isFinite(zoom) && zoom > 0 ? Math.max(0.25, zoom) : 1
  return screenPx / safeZoom
}

export type SnapGuideLine = {
  id: string
  orientation: 'horizontal' | 'vertical'
  /** Flow-space X (for vertical) or Y (for horizontal) coordinate. */
  coord: number
  /** Flow-space start and end coordinate along the perpendicular axis. */
  start: number
  end: number
}

export type SnapResult = {
  dx: number
  dy: number
  guides: SnapGuideLine[]
}

type RectAnchors = {
  left: number
  centerX: number
  right: number
  top: number
  centerY: number
  bottom: number
}

type AxisGuideBucket = {
  coord: number
  start: number
  end: number
  bestDist: number
}

function isFiniteRect(
  position: { x: number; y: number },
  width: number,
  height: number
): boolean {
  return (
    Number.isFinite(position.x) &&
    Number.isFinite(position.y) &&
    Number.isFinite(width) &&
    Number.isFinite(height)
  )
}

function getAxisValues(
  rect: RectAnchors,
  axis: 'x' | 'y'
): [number, number, number] {
  if (axis === 'x') {
    return [rect.left, rect.centerX, rect.right]
  }
  return [rect.top, rect.centerY, rect.bottom]
}

function findBestSnapDelta(
  dragged: RectAnchors,
  candidates: readonly RectAnchors[],
  axis: 'x' | 'y',
  threshold: number
): { snapped: boolean; delta: number } {
  const draggedValues = getAxisValues(dragged, axis)
  let bestAbs = Number.POSITIVE_INFINITY
  let bestDelta = 0

  for (const candidate of candidates) {
    const candidateValues = getAxisValues(candidate, axis)
    for (const dVal of draggedValues) {
      for (const cVal of candidateValues) {
        const delta = cVal - dVal
        const dist = Math.abs(delta)
        if (dist <= threshold && dist < bestAbs) {
          bestAbs = dist
          bestDelta = delta === 0 ? 0 : delta
        }
      }
    }
  }

  return {
    snapped: bestAbs <= threshold,
    delta: bestDelta,
  }
}

function collectAxisGuides(
  snapped: RectAnchors,
  candidates: readonly RectAnchors[],
  orientation: 'horizontal' | 'vertical'
): SnapGuideLine[] {
  const isHorizontal = orientation === 'horizontal'
  const axis = isHorizontal ? 'y' : 'x'
  const prefix = isHorizontal ? 'h' : 'v'
  const snappedValues = getAxisValues(snapped, axis)
  const baseStart = isHorizontal ? snapped.left : snapped.top
  const baseEnd = isHorizontal ? snapped.right : snapped.bottom
  const buckets = new Map<number, AxisGuideBucket>()

  for (const dVal of snappedValues) {
    let matched = false
    let spanStart = baseStart
    let spanEnd = baseEnd
    let bestDist = Number.POSITIVE_INFINITY
    let bestCoord = dVal

    for (const candidate of candidates) {
      const candidateValues = getAxisValues(candidate, axis)
      let candidateBestDist = Number.POSITIVE_INFINITY
      let candidateBestCoord = 0

      for (const cVal of candidateValues) {
        const dist = Math.abs(cVal - dVal)
        if (dist <= ALIGN_TOLERANCE && dist < candidateBestDist) {
          candidateBestDist = dist
          candidateBestCoord = cVal
        }
      }

      if (candidateBestDist <= ALIGN_TOLERANCE) {
        matched = true
        const cStart = isHorizontal ? candidate.left : candidate.top
        const cEnd = isHorizontal ? candidate.right : candidate.bottom
        spanStart = Math.min(spanStart, cStart)
        spanEnd = Math.max(spanEnd, cEnd)
        if (candidateBestDist < bestDist) {
          bestDist = candidateBestDist
          bestCoord = candidateBestCoord
        }
      }
    }

    if (!matched) continue

    const coord = bestCoord === 0 ? 0 : bestCoord
    const key = Math.round(coord) || 0
    const existing = buckets.get(key)
    if (existing) {
      existing.start = Math.min(existing.start, spanStart)
      existing.end = Math.max(existing.end, spanEnd)
      if (bestDist < existing.bestDist) {
        existing.coord = coord
        existing.bestDist = bestDist
      }
    } else if (buckets.size < MAX_GUIDES_PER_AXIS) {
      buckets.set(key, {
        coord,
        start: spanStart,
        end: spanEnd,
        bestDist,
      })
    }
  }

  const lines: SnapGuideLine[] = []
  for (const [roundedCoord, bucket] of buckets) {
    lines.push({
      id: `${prefix}-${roundedCoord}`,
      orientation,
      coord: bucket.coord,
      start: bucket.start,
      end: bucket.end,
    })
  }
  return lines
}

export function computeSnapGuides(
  draggedNodes: Array<{
    id: string
    position: { x: number; y: number }
    width: number
    height: number
  }>,
  allNodes: CanvasPersistedNode[],
  threshold = DEFAULT_SNAP_SCREEN_PX
): SnapResult {
  if (
    draggedNodes.length === 0 ||
    !Number.isFinite(threshold) ||
    threshold < 0
  ) {
    return { dx: 0, dy: 0, guides: [] }
  }

  const draggedIds = new Set<string>()
  let minLeft = Number.POSITIVE_INFINITY
  let minTop = Number.POSITIVE_INFINITY
  let maxRight = Number.NEGATIVE_INFINITY
  let maxBottom = Number.NEGATIVE_INFINITY

  for (const node of draggedNodes) {
    draggedIds.add(node.id)
    if (!isFiniteRect(node.position, node.width, node.height)) continue
    minLeft = Math.min(minLeft, node.position.x)
    minTop = Math.min(minTop, node.position.y)
    maxRight = Math.max(maxRight, node.position.x + node.width)
    maxBottom = Math.max(maxBottom, node.position.y + node.height)
  }

  if (!Number.isFinite(minLeft)) {
    return { dx: 0, dy: 0, guides: [] }
  }

  const draggingGroup = allNodes.some(
    (node) => draggedIds.has(node.id) && node.type === 'group'
  )

  const candidates: RectAnchors[] = []
  for (const node of allNodes) {
    if (draggedIds.has(node.id)) continue
    if (!draggingGroup && node.type === 'group') continue
    if (!isFiniteRect(node.position, node.width, node.height)) continue
    const left = node.position.x
    const top = node.position.y
    const right = left + node.width
    const bottom = top + node.height
    candidates.push({
      left,
      centerX: (left + right) / 2,
      right,
      top,
      centerY: (top + bottom) / 2,
      bottom,
    })
  }

  if (candidates.length === 0) {
    return { dx: 0, dy: 0, guides: [] }
  }

  const draggedBox: RectAnchors = {
    left: minLeft,
    centerX: (minLeft + maxRight) / 2,
    right: maxRight,
    top: minTop,
    centerY: (minTop + maxBottom) / 2,
    bottom: maxBottom,
  }

  const snapX = findBestSnapDelta(draggedBox, candidates, 'x', threshold)
  const snapY = findBestSnapDelta(draggedBox, candidates, 'y', threshold)

  if (!snapX.snapped && !snapY.snapped) {
    return { dx: 0, dy: 0, guides: [] }
  }

  const snappedBox: RectAnchors = {
    left: draggedBox.left + snapX.delta,
    centerX: draggedBox.centerX + snapX.delta,
    right: draggedBox.right + snapX.delta,
    top: draggedBox.top + snapY.delta,
    centerY: draggedBox.centerY + snapY.delta,
    bottom: draggedBox.bottom + snapY.delta,
  }

  const guides: SnapGuideLine[] = []
  if (snapY.snapped) {
    guides.push(...collectAxisGuides(snappedBox, candidates, 'horizontal'))
  }
  if (snapX.snapped) {
    guides.push(...collectAxisGuides(snappedBox, candidates, 'vertical'))
  }

  return {
    dx: snapX.delta,
    dy: snapY.delta,
    guides,
  }
}

const CONNECTION_PORT_OFFSET = HANDLE_CENTER_OFFSET_PX
const CONNECTION_PORT_SNAP_SCREEN_PX = 56
const CONNECTION_HALO_SCREEN_PX = 32
const CONNECTION_APPROACH_SCREEN_PX = 88

export type ConnectionSnapReason = 'inside' | 'port' | 'halo'

export type ConnectionSnapResult = {
  /** Candidate node locked for immediate magnetic connection on drop. */
  snapNodeId: string | null
  /** Nearby valid candidate node entering the pre-highlight approach zone. */
  approachNodeId: string | null
  reason: ConnectionSnapReason | null
}

function distanceToRect(
  px: number,
  py: number,
  left: number,
  top: number,
  right: number,
  bottom: number
): number {
  const dx = Math.max(left - px, 0, px - right)
  const dy = Math.max(top - py, 0, py - bottom)
  return Math.hypot(dx, dy)
}

/**
 * Computes progressive live connection zones during wire drag:
 * 1. Inside any eligible target card body (`inside`, full-card drop zone).
 * 2. Within 56 screen-px of an eligible card's receiving `(+)` port (`port`).
 * 3. Within 32 screen-px around an eligible card's outer border (`halo`).
 * 4. Within 88 screen-px around an eligible card (`approachNodeId` preview).
 */
export function findConnectionSnapTarget(
  cursor: { x: number; y: number },
  fromNodeId: string,
  fromHandleType: 'source' | 'target',
  nodes: readonly CanvasPersistedNode[],
  zoom: number
): ConnectionSnapResult {
  if (!Number.isFinite(cursor.x) || !Number.isFinite(cursor.y)) {
    return { snapNodeId: null, approachNodeId: null, reason: null }
  }

  const safeZoom = Number.isFinite(zoom) && zoom > 0 ? Math.max(0.25, zoom) : 1
  const invZoom = Math.min(MAX_HANDLE_INV_ZOOM, Math.max(1, 1 / safeZoom))
  const portRadius = CONNECTION_PORT_SNAP_SCREEN_PX / safeZoom
  const haloMargin = CONNECTION_HALO_SCREEN_PX / safeZoom
  const approachMargin = CONNECTION_APPROACH_SCREEN_PX / safeZoom

  let insideId: string | null = null
  let insideDist = Number.POSITIVE_INFINITY
  let portId: string | null = null
  let portDist = portRadius
  let haloId: string | null = null
  let haloDist = haloMargin
  let approachId: string | null = null
  let approachDist = approachMargin

  for (const candidate of nodes) {
    if (candidate.id === fromNodeId) continue
    if (
      fromHandleType === 'source' &&
      (candidate.type === 'group' || candidate.type === 'audio')
    ) {
      continue
    }
    if (!isFiniteRect(candidate.position, candidate.width, candidate.height)) {
      continue
    }

    const left = candidate.position.x
    const top = candidate.position.y
    const right = left + candidate.width
    const bottom = top + candidate.height
    const midX = (left + right) / 2
    const midY = (top + bottom) / 2

    if (
      cursor.x >= left &&
      cursor.x <= right &&
      cursor.y >= top &&
      cursor.y <= bottom
    ) {
      const centerDist = Math.hypot(cursor.x - midX, cursor.y - midY)
      if (centerDist < insideDist) {
        insideDist = centerDist
        insideId = candidate.id
      }
      continue
    }

    const portX =
      fromHandleType === 'source'
        ? left - CONNECTION_PORT_OFFSET * invZoom
        : right + CONNECTION_PORT_OFFSET * invZoom
    const dPort = Math.hypot(cursor.x - portX, cursor.y - midY)
    if (dPort <= portDist) {
      portDist = dPort
      portId = candidate.id
    }

    const dRect = distanceToRect(cursor.x, cursor.y, left, top, right, bottom)
    if (dRect <= haloDist) {
      haloDist = dRect
      haloId = candidate.id
    }
    if (dRect <= approachDist) {
      approachDist = dRect
      approachId = candidate.id
    }
  }

  if (insideId) {
    return { snapNodeId: insideId, approachNodeId: null, reason: 'inside' }
  }
  if (portId) {
    return { snapNodeId: portId, approachNodeId: null, reason: 'port' }
  }
  if (haloId) {
    return { snapNodeId: haloId, approachNodeId: null, reason: 'halo' }
  }
  return { snapNodeId: null, approachNodeId: approachId, reason: null }
}
