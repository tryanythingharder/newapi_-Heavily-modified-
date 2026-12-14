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
 * `focusViewportForNode` adapted from basketikun/infinite-canvas
 * (packages/workbench/src/lib/canvas/canvas-node-geometry.ts), MIT License:
 * Copyright (c) 2026 basketikun
 */
import type { CanvasPersistedNode, CanvasViewport } from '../types'
import { CARD_TILE_COL_GAP, CARD_TILE_ROW_GAP } from './group-geometry'

const HORIZONTAL_GAP = CARD_TILE_COL_GAP
const VERTICAL_GAP = CARD_TILE_ROW_GAP
const CONTINUATION_GAP = 104

export function cardDimensionsForRatio(
  kind: 'image' | 'video',
  ratioId?: string,
  naturalWidth?: number,
  naturalHeight?: number
): { width: number; height: number } {
  const baseShortSide = 300
  const maxLongSide = 540
  let ratio = kind === 'video' ? 16 / 9 : 1

  if (
    naturalWidth &&
    naturalHeight &&
    Number.isFinite(naturalWidth) &&
    Number.isFinite(naturalHeight) &&
    naturalWidth > 0 &&
    naturalHeight > 0
  ) {
    ratio = naturalWidth / naturalHeight
  } else if (ratioId && ratioId.includes(':')) {
    const parts = ratioId.split(':')
    const w = Number(parts[0])
    const h = Number(parts[1])
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
      ratio = w / h
    }
  }

  const clamped = Math.min(2.4, Math.max(0.42, ratio))
  if (clamped >= 1) {
    const rawWidth = Math.round(baseShortSide * clamped)
    if (rawWidth <= maxLongSide) {
      return { width: rawWidth, height: baseShortSide }
    }
    return {
      width: maxLongSide,
      height: Math.max(200, Math.round(maxLongSide / clamped)),
    }
  }
  const rawHeight = Math.round(baseShortSide / clamped)
  if (rawHeight <= maxLongSide) {
    return { width: baseShortSide, height: rawHeight }
  }
  return {
    width: Math.max(200, Math.round(maxLongSide * clamped)),
    height: maxLongSide,
  }
}

function isFinitePositive(value: number | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
}

function toSafeInset(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, value)
    : 0
}

function overlapsAny(
  rect: { x: number; y: number; width: number; height: number },
  existing: CanvasPersistedNode[]
): boolean {
  const margin = 12
  for (const node of existing) {
    if (node.type === 'group') continue
    if (
      !Number.isFinite(node.position.x) ||
      !Number.isFinite(node.position.y) ||
      !isFinitePositive(node.width) ||
      !isFinitePositive(node.height)
    ) {
      continue
    }
    const intersects =
      rect.x < node.position.x + node.width + margin &&
      rect.x + rect.width + margin > node.position.x &&
      rect.y < node.position.y + node.height + margin &&
      rect.y + rect.height + margin > node.position.y
    if (intersects) return true
  }
  return false
}

export function findNonOverlappingPosition(
  preferred: { x: number; y: number },
  size: { width: number; height: number },
  existing: CanvasPersistedNode[],
  direction: 'right' | 'down' = 'right'
): { x: number; y: number } {
  const safeWidth = isFinitePositive(size.width) ? size.width : 1
  const safeHeight = isFinitePositive(size.height) ? size.height : 1
  let candidate = {
    x: Number.isFinite(preferred.x) ? Math.round(preferred.x) : 0,
    y: Number.isFinite(preferred.y) ? Math.round(preferred.y) : 0,
  }
  for (let step = 0; step < 30; step += 1) {
    if (
      !overlapsAny(
        {
          x: candidate.x,
          y: candidate.y,
          width: safeWidth,
          height: safeHeight,
        },
        existing
      )
    ) {
      return candidate
    }
    if (direction === 'right') {
      candidate = {
        x: candidate.x,
        y: candidate.y + safeHeight + VERTICAL_GAP,
      }
    } else {
      candidate = {
        x: candidate.x + safeWidth + HORIZONTAL_GAP,
        y: candidate.y,
      }
    }
  }
  return candidate
}

/**
 * Computes side-by-side grid positions for concurrent batch comparison draws,
 * starting immediately to the right of `anchor`.
 */
export function computeSiblingPositions(
  anchor: CanvasPersistedNode,
  count: number,
  size: { width: number; height: number },
  existing: CanvasPersistedNode[]
): Array<{ x: number; y: number }> {
  const safeCount = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0
  const safeWidth = isFinitePositive(size.width) ? size.width : 300
  const safeHeight = isFinitePositive(size.height) ? size.height : 200
  const anchorX = Number.isFinite(anchor.position.x) ? anchor.position.x : 0
  const anchorY = Number.isFinite(anchor.position.y) ? anchor.position.y : 0
  const results: Array<{ x: number; y: number }> = []
  const placed: CanvasPersistedNode[] = [...existing]
  for (let i = 0; i < safeCount; i += 1) {
    const preferred = {
      x: anchorX + (i + 1) * (safeWidth + HORIZONTAL_GAP),
      y: anchorY,
    }
    const pos = findNonOverlappingPosition(
      preferred,
      { width: safeWidth, height: safeHeight },
      placed,
      'right'
    )
    results.push(pos)
    placed.push({
      id: `__virtual_${i}`,
      type: 'image',
      position: pos,
      width: safeWidth,
      height: safeHeight,
      data: { kind: 'image', title: '' },
    })
  }
  return results
}

export function computeRightContinuationPosition(
  source: CanvasPersistedNode,
  size: { width: number; height: number },
  existing: CanvasPersistedNode[]
): { x: number; y: number } {
  const srcX = Number.isFinite(source.position.x) ? source.position.x : 0
  const srcY = Number.isFinite(source.position.y) ? source.position.y : 0
  const srcW = isFinitePositive(source.width) ? source.width : 300
  const srcH = isFinitePositive(source.height) ? source.height : 200
  const safeSize = {
    width: isFinitePositive(size.width) ? size.width : 300,
    height: isFinitePositive(size.height) ? size.height : 200,
  }
  const preferred = {
    x: srcX + srcW + CONTINUATION_GAP,
    y: srcY + Math.round((srcH - safeSize.height) / 2),
  }
  return findNonOverlappingPosition(preferred, safeSize, existing, 'right')
}

export type FocusFrame = {
  above?: number
  below?: number
  topInset?: number
  bottomInset?: number
  leftInset?: number
  rightInset?: number
}

/**
 * Centers a node inside the usable viewport while leaving room around side
 * drawers (`leftInset` / `rightInset`), top chrome (`topInset`), floating
 * toolbars (`above` / `below`), and the bottom prompt generation bar (`bottomInset`).
 */
export function focusViewportForNode(
  node: Pick<CanvasPersistedNode, 'position' | 'width' | 'height'>,
  containerSize: { width: number; height: number },
  frame: FocusFrame = {}
): CanvasViewport {
  const safeContainerW = isFinitePositive(containerSize.width)
    ? containerSize.width
    : 1280
  const safeContainerH = isFinitePositive(containerSize.height)
    ? containerSize.height
    : 720
  const nodeX = Number.isFinite(node.position.x) ? node.position.x : 0
  const nodeY = Number.isFinite(node.position.y) ? node.position.y : 0
  const nodeW = isFinitePositive(node.width) ? node.width : 300
  const nodeH = isFinitePositive(node.height) ? node.height : 200

  const above = toSafeInset(frame.above)
  const below = toSafeInset(frame.below)
  const topInset = toSafeInset(frame.topInset)
  const bottomInset = toSafeInset(frame.bottomInset)
  let leftInset = toSafeInset(frame.leftInset)
  let rightInset = toSafeInset(frame.rightInset)

  const minSafeW = Math.min(safeContainerW * 0.45, 220)
  const horizTotal = leftInset + rightInset
  if (horizTotal > 0 && safeContainerW - horizTotal < minSafeW) {
    const scale = Math.max(0, safeContainerW - minSafeW) / horizTotal
    leftInset *= scale
    rightInset *= scale
  }

  const usableW = Math.max(1, safeContainerW - leftInset - rightInset)
  const usableH = Math.max(1, safeContainerH - topInset - bottomInset)
  const cx = nodeX + nodeW / 2
  const cy = nodeY + nodeH / 2
  const verticalRoom = Math.max(120, usableH * 0.92 - above - below)
  const horizontalRoom = Math.max(120, usableW * 0.85)
  const rawZoom = Math.min(
    (usableW * 0.6) / nodeW,
    horizontalRoom / nodeW,
    (safeContainerH * 0.6) / nodeH,
    verticalRoom / nodeH
  )
  const zoom = Number.isFinite(rawZoom)
    ? Math.min(Math.max(rawZoom, 0.15), 1)
    : 1
  const blockHeight = above + nodeH * zoom + below
  const slack = usableH - blockHeight
  const blockTop = topInset + slack * (below > 0 && slack > 0 ? 0.72 : 0.5)
  const usableCenterX = leftInset + usableW / 2
  return {
    x: usableCenterX - cx * zoom,
    y: blockTop + blockHeight / 2 - cy * zoom - (below - above) / 2,
    zoom,
  }
}

export type SafeFitOptions = {
  left?: number
  right?: number
  top?: number
  bottom?: number
  fillRatio?: number
  minZoom?: number
  maxZoom?: number
}

/**
 * Fits a set of nodes centered inside the unobscured viewport rect after
 * subtracting floating chrome (top header, left rail, asset/AI drawers, bottom dock).
 */
export function fitViewportToNodes(
  nodes: ReadonlyArray<
    Pick<CanvasPersistedNode, 'position' | 'width' | 'height'>
  >,
  containerSize: { width: number; height: number },
  options: SafeFitOptions = {}
): CanvasViewport | null {
  if (
    nodes.length === 0 ||
    !Number.isFinite(containerSize.width) ||
    !Number.isFinite(containerSize.height) ||
    containerSize.width <= 0 ||
    containerSize.height <= 0
  ) {
    return null
  }

  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY

  for (const node of nodes) {
    if (
      !Number.isFinite(node.position.x) ||
      !Number.isFinite(node.position.y) ||
      !Number.isFinite(node.width) ||
      !Number.isFinite(node.height)
    ) {
      continue
    }
    const w = Math.max(1, node.width)
    const h = Math.max(1, node.height)
    if (node.position.x < minX) minX = node.position.x
    if (node.position.y < minY) minY = node.position.y
    if (node.position.x + w > maxX) maxX = node.position.x + w
    if (node.position.y + h > maxY) maxY = node.position.y + h
  }

  if (
    !Number.isFinite(minX) ||
    !Number.isFinite(minY) ||
    !Number.isFinite(maxX) ||
    !Number.isFinite(maxY)
  ) {
    return null
  }

  let left = Math.max(0, options.left ?? 108)
  let right = Math.max(0, options.right ?? 84)
  let top = Math.max(0, options.top ?? 116)
  let bottom = Math.max(0, options.bottom ?? 112)

  // Gracefully shrink insets on very narrow/short windows so the usable rect never collapses.
  const minSafeW = Math.min(containerSize.width * 0.55, 220)
  const horizTotal = left + right
  if (horizTotal > 0 && containerSize.width - horizTotal < minSafeW) {
    const scale = Math.max(0, containerSize.width - minSafeW) / horizTotal
    left *= scale
    right *= scale
  }
  const minSafeH = Math.min(containerSize.height * 0.55, 180)
  const vertTotal = top + bottom
  if (vertTotal > 0 && containerSize.height - vertTotal < minSafeH) {
    const scale = Math.max(0, containerSize.height - minSafeH) / vertTotal
    top *= scale
    bottom *= scale
  }

  const safeW = Math.max(1, containerSize.width - left - right)
  const safeH = Math.max(1, containerSize.height - top - bottom)
  const boxW = Math.max(1, maxX - minX)
  const boxH = Math.max(1, maxY - minY)
  const fillRatio = Math.min(1, Math.max(0.4, options.fillRatio ?? 0.9))
  const minZoom = options.minZoom ?? 0.08
  const maxZoom = options.maxZoom ?? 1

  const rawZoom = Math.min(safeW / boxW, safeH / boxH) * fillRatio
  const zoom = Math.min(maxZoom, Math.max(minZoom, rawZoom))
  const safeCenterX = left + safeW / 2
  const safeCenterY = top + safeH / 2
  const boxCenterX = minX + boxW / 2
  const boxCenterY = minY + boxH / 2

  return {
    x: safeCenterX - boxCenterX * zoom,
    y: safeCenterY - boxCenterY * zoom,
    zoom,
  }
}

export type AdaptiveFocusOptions = {
  kind: 'group' | 'media' | 'audio'
  left?: number
  right?: number
  minZoom?: number
}

/**
 * Jimeng-style adaptive double-click focus viewport:
 * - When zoomed far out (`currentZoom < comfortableZoom`), steps gently up to a
 *   comfortable overview band (`~48–60%`, capped at `~2.15x` per double-click)
 *   so surrounding context, top toolbar, and bottom prompt bar stay unobstructed.
 * - When already within `[comfortableZoom, closeZoom]`, preserves `currentZoom`
 *   and smoothly centers the node without jarring zoom jumps.
 * - When zoomed past `closeZoom` (e.g. `104%+` clipped off-screen), pulls back
 *   to `closeZoom` (`~88%` for single cards, `~56–88%` for groups) instead of
 *   shrinking all the way down to `comfortableZoom`.
 */
export function computeAdaptiveFocusViewport(
  node: Pick<CanvasPersistedNode, 'position' | 'width' | 'height'>,
  containerSize: { width: number; height: number },
  currentZoom: number,
  options: AdaptiveFocusOptions
): CanvasViewport | null {
  if (
    !Number.isFinite(containerSize.width) ||
    !Number.isFinite(containerSize.height) ||
    containerSize.width <= 0 ||
    containerSize.height <= 0 ||
    !Number.isFinite(node.position.x) ||
    !Number.isFinite(node.position.y)
  ) {
    return null
  }

  const nodeW = isFinitePositive(node.width) ? node.width : 300
  const nodeH = isFinitePositive(node.height) ? node.height : 200
  const minZoom = options.minZoom ?? 0.08
  const safeCurrentZoom =
    Number.isFinite(currentZoom) && currentZoom > 0 ? currentZoom : 1

  let left = Math.max(0, options.left ?? 108)
  let right = Math.max(0, options.right ?? 84)
  const minSafeW = Math.min(containerSize.width * 0.55, 220)
  if (left + right > 0 && containerSize.width - (left + right) < minSafeW) {
    const scale = Math.max(0, containerSize.width - minSafeW) / (left + right)
    left *= scale
    right *= scale
  }
  const safeW = Math.max(1, containerSize.width - left - right)

  let top = 120
  let bottom = 96
  let comfortableZoom: number
  let closeZoom: number

  if (options.kind === 'group') {
    top = 128
    bottom = 88
    const safeH = Math.max(180, containerSize.height - top - bottom)
    comfortableZoom = Math.min(
      0.76,
      Math.max(
        minZoom,
        Math.min((safeW * 0.72) / nodeW, (safeH * 0.72) / nodeH)
      )
    )
    closeZoom = Math.min(
      0.88,
      Math.max(
        comfortableZoom,
        Math.min((safeW * 0.84) / nodeW, (safeH * 0.82) / nodeH)
      )
    )
  } else {
    top = 124
    bottom =
      options.kind === 'media'
        ? Math.min(244, Math.round(containerSize.height * 0.28))
        : 96
    const safeHWithBars = Math.max(180, containerSize.height - top - bottom)
    const safeHClean = Math.max(180, containerSize.height - 84 - 72)
    comfortableZoom = Math.min(
      0.6,
      Math.max(
        minZoom,
        Math.min((safeW * 0.36) / nodeW, (safeHWithBars * 0.56) / nodeH)
      )
    )
    closeZoom = Math.min(
      0.88,
      Math.max(
        comfortableZoom,
        Math.min((safeW * 0.62) / nodeW, (safeHClean * 0.62) / nodeH)
      )
    )
  }

  let targetZoom = safeCurrentZoom
  if (safeCurrentZoom < comfortableZoom - 0.015) {
    const steppedFloor =
      options.kind === 'group' ? comfortableZoom * 0.85 : Math.min(0.48, comfortableZoom)
    targetZoom = Math.min(
      comfortableZoom,
      Math.max(safeCurrentZoom * 2.15, steppedFloor)
    )
  } else if (safeCurrentZoom > closeZoom + 0.015) {
    targetZoom = closeZoom
  }

  const safeHCenter = Math.max(1, containerSize.height - top - bottom)
  const safeCenterX = left + safeW / 2
  const safeCenterY = top + safeHCenter / 2
  const boxCenterX = node.position.x + nodeW / 2
  const boxCenterY = node.position.y + nodeH / 2

  return {
    x: safeCenterX - boxCenterX * targetZoom,
    y: safeCenterY - boxCenterY * targetZoom,
    zoom: targetZoom,
  }
}

export type ViewportOcclusionInsets = {
  left?: number
  right?: number
  top?: number
  bottom?: number
}

/**
 * Returns true when at least one node rectangle intersects the unoccluded
 * visible screen viewport `[left, top, width - right, height - bottom]`.
 * Empty boards, unmeasured containers, or fully occluded viewports return
 * `true` so callers do not flash a false "offscreen" banner.
 */
export function hasAnyVisibleNodeInViewport(
  nodes: ReadonlyArray<Pick<CanvasPersistedNode, 'position' | 'width' | 'height'>>,
  viewport: CanvasViewport,
  containerSize: { width: number; height: number },
  insets?: ViewportOcclusionInsets
): boolean {
  if (nodes.length === 0) return true
  if (
    !Number.isFinite(containerSize.width) ||
    !Number.isFinite(containerSize.height) ||
    containerSize.width <= 0 ||
    containerSize.height <= 0 ||
    !Number.isFinite(viewport.zoom) ||
    viewport.zoom <= 0 ||
    !Number.isFinite(viewport.x) ||
    !Number.isFinite(viewport.y)
  ) {
    return true
  }
  const minX = Math.max(0, insets?.left ?? 0)
  const minY = Math.max(0, insets?.top ?? 0)
  const maxX = containerSize.width - Math.max(0, insets?.right ?? 0)
  const maxY = containerSize.height - Math.max(0, insets?.bottom ?? 0)
  if (maxX <= minX || maxY <= minY) return true

  const { x: vx, y: vy, zoom } = viewport
  for (const node of nodes) {
    if (!Number.isFinite(node.position.x) || !Number.isFinite(node.position.y)) {
      continue
    }
    const nw = isFinitePositive(node.width) ? node.width : 300
    const nh = isFinitePositive(node.height) ? node.height : 200
    const sx1 = node.position.x * zoom + vx
    const sy1 = node.position.y * zoom + vy
    const sx2 = (node.position.x + nw) * zoom + vx
    const sy2 = (node.position.y + nh) * zoom + vy
    if (sx2 > minX && sx1 < maxX && sy2 > minY && sy1 < maxY) {
      return true
    }
  }
  return false
}
