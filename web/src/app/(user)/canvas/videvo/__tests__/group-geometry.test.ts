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
// @ts-ignore Bun supplies its test API at runtime.
import { describe, expect, it } from 'bun:test'

import {
  buildGroupFromSelection,
  canGroupNodes,
  CARD_TILE_COL_GAP,
  CARD_TILE_ROW_GAP,
  CARD_TITLE_FLOW_CLEARANCE,
  filterMarqueeSelection,
  findGroupDropTarget,
  GROUP_WRAP_PADDING,
  GROUP_WRAP_SIDE_PADDING,
  GROUP_WRAP_TOP_PADDING,
  HANDLE_CENTER_OFFSET_PX,
  HANDLE_OUTER_RIM_PX,
  MAX_HANDLE_INV_ZOOM,
  isSingleGroupOnlySelection,
  snapNodesIntoGroup,
  ungroupSelection,
} from '../lib/group-geometry'
import {
  computeAdaptiveFocusViewport,
  fitViewportToNodes,
} from '../lib/node-layout'
import { computeSnapGuides, findConnectionSnapTarget } from '../lib/snap-guides'
import type { CanvasPersistedEdge, CanvasPersistedNode } from '../types'

function makeNode(
  id: string,
  x: number,
  y: number,
  width = 200,
  height = 150,
  type: 'image' | 'video' | 'audio' | 'group' = 'image',
  groupId?: string
): CanvasPersistedNode {
  return {
    id,
    type,
    position: { x, y },
    width,
    height,
    data: { kind: type, title: id, groupId },
  }
}

describe('canvas group geometry', () => {
  it('wraps selected nodes into a group frame with padding and assigns groupId', () => {
    const a = makeNode('a', 100, 100, 200, 150)
    const b = makeNode('b', 360, 140, 200, 150)

    expect(canGroupNodes(new Set(['a']), [a, b])).toBe(false)
    expect(canGroupNodes(new Set(['a', 'b']), [a, b])).toBe(true)

    const result = buildGroupFromSelection(
      new Set(['a', 'b']),
      [a, b],
      [],
      'grp_1',
      'Act 1',
      'amber'
    )

    expect(result).not.toBeNull()
    const group = result?.nodes.find((n) => n.id === 'grp_1')
    expect(group?.position).toEqual({
      x: 100 - GROUP_WRAP_SIDE_PADDING,
      y: 100 - GROUP_WRAP_TOP_PADDING,
    })
    expect(group?.width).toBe(460 + GROUP_WRAP_SIDE_PADDING * 2)
    expect(group?.height).toBe(
      190 + GROUP_WRAP_TOP_PADDING + GROUP_WRAP_PADDING
    )
    expect(group?.data.groupColor).toBe('amber')
    expect(result?.nodes.find((n) => n.id === 'a')?.data.groupId).toBe('grp_1')
    expect(result?.nodes.find((n) => n.id === 'b')?.data.groupId).toBe('grp_1')
    expect(result?.selectedIds).toEqual(['grp_1'])
  })

  it('auto-expands a group when an oversized card is dropped onto it', () => {
    const group = makeNode('grp_1', 100, 100, 260, 200, 'group')
    const big = makeNode('big', 50, 80, 500, 320, 'image')

    const target = findGroupDropTarget(new Set(['big']), [group, big])
    expect(target?.id).toBe('grp_1')

    const snapped = snapNodesIntoGroup(new Set(['big']), [group, big], group)
    const grownGroup = snapped.find((n) => n.id === 'grp_1')
    const movedBig = snapped.find((n) => n.id === 'big')

    expect(movedBig?.data.groupId).toBe('grp_1')
    expect(grownGroup?.width).toBeGreaterThanOrEqual(
      big.width + GROUP_WRAP_SIDE_PADDING * 2
    )
    expect(grownGroup?.height).toBeGreaterThanOrEqual(
      big.height + GROUP_WRAP_TOP_PADDING + GROUP_WRAP_PADDING
    )
  })

  it('ungroups a group frame, clears member groupId, and removes edges attached to the group', () => {
    const group = makeNode('grp_1', 0, 0, 500, 400, 'group')
    const a = makeNode('a', 40, 80, 180, 120, 'image', 'grp_1')
    const b = makeNode('b', 260, 80, 180, 120, 'image', 'grp_1')
    const target = makeNode('vid', 600, 80, 300, 180, 'video')
    const edges: CanvasPersistedEdge[] = [
      { id: 'e_grp', source: 'grp_1', target: 'vid', role: 'reference' },
      { id: 'e_keep', source: 'a', target: 'vid', role: 'first_frame' },
    ]

    const result = ungroupSelection(
      new Set(['grp_1']),
      [group, a, b, target],
      edges
    )

    expect(result).not.toBeNull()
    expect(result?.nodes.some((n) => n.id === 'grp_1')).toBe(false)
    expect(
      result?.nodes.find((n) => n.id === 'a')?.data.groupId
    ).toBeUndefined()
    expect(
      result?.nodes.find((n) => n.id === 'b')?.data.groupId
    ).toBeUndefined()
    expect(result?.edges).toEqual([
      { id: 'e_keep', source: 'a', target: 'vid', role: 'first_frame' },
    ])
  })

  it('snaps dragged equal-height card to aligned neighbor and emits top/center/bottom guides', () => {
    const fixed = makeNode('fixed', 100, 200, 300, 180, 'video')
    const moved = makeNode('moved', 500, 204, 300, 180, 'video')
    const snap = computeSnapGuides(
      [
        {
          id: moved.id,
          position: moved.position,
          width: moved.width,
          height: moved.height,
        },
      ],
      [fixed, moved],
      6
    )

    expect(snap.dy).toBe(-4)
    expect(snap.dx).toBe(0)
    const horizontal = snap.guides.filter((g) => g.orientation === 'horizontal')
    expect(horizontal.map((g) => g.coord).sort((a, b) => a - b)).toEqual([
      200, 290, 380,
    ])
    expect(horizontal[0]?.start).toBe(100)
    expect(horizontal[0]?.end).toBe(800)
  })

  it('ignores group nodes as snap targets when dragging regular cards', () => {
    const group = makeNode('grp', 100, 100, 600, 400, 'group')
    const moved = makeNode('moved', 103, 102, 200, 150, 'image')
    const snap = computeSnapGuides(
      [
        {
          id: moved.id,
          position: moved.position,
          width: moved.width,
          height: moved.height,
        },
      ],
      [group, moved],
      6
    )

    expect(snap.dx).toBe(0)
    expect(snap.dy).toBe(0)
    expect(snap.guides).toHaveLength(0)
  })

  it('locks live connection snap across full card body, port radius, halo, and approach zones', () => {
    const src = makeNode('src', 0, 100, 300, 300, 'image')
    const vid = makeNode('vid', 500, 100, 533, 300, 'video')
    const grp = makeNode('grp', 500, 460, 600, 300, 'group')
    const aud = makeNode('aud', 500, 820, 332, 118, 'audio')
    const nodes = [src, vid, grp, aud]

    // Far-right interior of a wide 533x300 video card immediately snaps ('inside')
    expect(
      findConnectionSnapTarget({ x: 990, y: 140 }, src.id, 'source', nodes, 1)
    ).toEqual({ snapNodeId: 'vid', approachNodeId: null, reason: 'inside' })

    // 45px left of vid center (within 56px of (+) port at x=475) snaps ('port')
    expect(
      findConnectionSnapTarget({ x: 430, y: 250 }, src.id, 'source', nodes, 1)
    ).toEqual({ snapNodeId: 'vid', approachNodeId: null, reason: 'port' })

    // 25px above vid top edge snaps ('halo', <=32px)
    expect(
      findConnectionSnapTarget({ x: 750, y: 75 }, src.id, 'source', nodes, 1)
    ).toEqual({ snapNodeId: 'vid', approachNodeId: null, reason: 'halo' })

    // 68px above vid top edge enters approach pre-highlight (<=88px) without hard lock
    expect(
      findConnectionSnapTarget({ x: 750, y: 32 }, src.id, 'source', nodes, 1)
    ).toEqual({ snapNodeId: null, approachNodeId: 'vid', reason: null })

    // Group and audio nodes are ineligible targets when dragging from a source handle
    expect(
      findConnectionSnapTarget({ x: 700, y: 600 }, src.id, 'source', nodes, 1)
    ).toEqual({ snapNodeId: null, approachNodeId: null, reason: null })
    expect(
      findConnectionSnapTarget({ x: 640, y: 880 }, src.id, 'source', nodes, 1)
    ).toEqual({ snapNodeId: null, approachNodeId: null, reason: null })

    // Audio node IS eligible as an upstream source when dragging backward from a target handle
    expect(
      findConnectionSnapTarget({ x: 640, y: 880 }, vid.id, 'target', nodes, 1)
    ).toEqual({ snapNodeId: 'aud', approachNodeId: null, reason: 'inside' })
  })
})

describe('fitViewportToNodes safe-area framing', () => {
  it('keeps fitted cards clear of floating rail and caps default zoom at 100%', () => {
    const cards = [
      makeNode('a', 0, 0, 260, 220),
      makeNode('b', 300, 0, 260, 220),
      makeNode('c', 680, 40, 320, 180),
    ]
    const vp = fitViewportToNodes(
      cards,
      { width: 1600, height: 900 },
      {
        left: 108,
        right: 84,
        top: 116,
        bottom: 112,
        fillRatio: 0.9,
        maxZoom: 1,
      }
    )
    expect(vp).not.toBeNull()
    if (!vp) return
    expect(vp.zoom).toBe(1)
    const screenLeft = vp.x
    const screenRight = vp.x + 1000 * vp.zoom
    expect(screenLeft).toBeGreaterThanOrEqual(108)
    expect(screenRight).toBeLessThanOrEqual(1600 - 84)
    expect(screenLeft + screenRight).toBeCloseTo(108 + (1600 - 84), 4)
  })

  it('shrinks and centers inside the remaining area when the AI drawer is open', () => {
    const cards = [
      makeNode('a', 0, 0, 320, 240),
      makeNode('b', 360, 0, 320, 240),
      makeNode('c', 720, 0, 360, 240),
    ]
    const rightInset = 400 + 14 + 48
    const vp = fitViewportToNodes(
      cards,
      { width: 1440, height: 900 },
      {
        left: 108,
        right: rightInset,
        top: 116,
        bottom: 112,
        fillRatio: 0.9,
        maxZoom: 1,
      }
    )
    expect(vp).not.toBeNull()
    if (!vp) return
    expect(vp.zoom).toBeLessThan(1)
    const screenLeft = vp.x
    const screenRight = vp.x + 1080 * vp.zoom
    expect(screenLeft).toBeGreaterThan(108)
    expect(screenRight).toBeLessThan(1440 - rightInset)
    expect(screenLeft + screenRight).toBeCloseTo(108 + (1440 - rightInset), 4)
  })

  it('scales double-click adaptive focus gently from far zoom, holds mid-range, and pulls back oversized zoom', () => {
    const landscape = makeNode('vid', 400, 200, 533, 300, 'video')
    const portrait = makeNode('img', 400, 200, 300, 533, 'image')
    const group = makeNode('grp', 0, 0, 1396, 804, 'group')

    // Far out (26%) -> gentle overview (~56%), never blasts straight to 100%.
    const fromFar = computeAdaptiveFocusViewport(
      landscape,
      { width: 1123, height: 922 },
      0.26,
      { kind: 'media' }
    )
    expect(fromFar?.zoom).toBeCloseTo(0.26 * 2.15, 3)
    expect(fromFar?.zoom ?? 1).toBeLessThanOrEqual(0.6)

    // Portrait card at 24% -> ~52% (matching Jimeng 24% -> 50%).
    const portraitFar = computeAdaptiveFocusViewport(
      portrait,
      { width: 1920, height: 960 },
      0.24,
      { kind: 'media' }
    )
    expect(portraitFar?.zoom).toBeCloseTo(0.24 * 2.15, 3)

    // Already in mid-range (72%) -> preserves zoom and only pans to center.
    const fromMid = computeAdaptiveFocusViewport(
      landscape,
      { width: 1123, height: 922 },
      0.72,
      { kind: 'media' }
    )
    expect(fromMid?.zoom).toBe(0.72)

    // Zoomed way in (104%) -> pulls gently back to 88% (larger than 56%, matching Jimeng 104% -> 89%).
    const fromClose = computeAdaptiveFocusViewport(
      portrait,
      { width: 1920, height: 960 },
      1.04,
      { kind: 'media' }
    )
    expect(fromClose?.zoom).toBeCloseTo(0.88, 3)

    // Group box at 26% frames cleanly around ~48% and pulls back from 110% to ~56%.
    const groupFar = computeAdaptiveFocusViewport(
      group,
      { width: 1123, height: 922 },
      0.26,
      { kind: 'group' }
    )
    expect(groupFar?.zoom ?? 0).toBeGreaterThan(0.45)
    expect(groupFar?.zoom ?? 1).toBeLessThan(0.55)
    const groupClose = computeAdaptiveFocusViewport(
      group,
      { width: 1123, height: 922 },
      1.1,
      { kind: 'group' }
    )
    expect(groupClose?.zoom ?? 0).toBeGreaterThan(groupFar?.zoom ?? 0)
    expect(groupClose?.zoom ?? 1).toBeLessThanOrEqual(0.6)
  })
})

describe('isSingleGroupOnlySelection', () => {
  it('suppresses outer multi-select frame only when a single group wraps every selected member', () => {
    const grpA = makeNode('grp_a', 0, 0, 600, 400, 'group')
    const grpB = makeNode('grp_b', 700, 0, 600, 400, 'group')
    const inA1 = {
      ...makeNode('a1', 30, 80, 200, 150, 'image'),
      data: { kind: 'image' as const, title: 'a1', groupId: 'grp_a' },
    }
    const inA2 = {
      ...makeNode('a2', 260, 80, 200, 150, 'video'),
      data: { kind: 'video' as const, title: 'a2', groupId: 'grp_a' },
    }
    const free = makeNode('free', 900, 80, 200, 150, 'image')

    expect(isSingleGroupOnlySelection([grpA, inA1, inA2])).toBe(true)
    expect(isSingleGroupOnlySelection([inA1, inA2])).toBe(false)
    expect(isSingleGroupOnlySelection([grpA, inA1, free])).toBe(false)
    expect(isSingleGroupOnlySelection([grpA, grpB])).toBe(false)
    expect(isSingleGroupOnlySelection([inA1, free])).toBe(false)
  })

  it('reserves enough top padding and row gap for max counter-scaled card titles without excessive waste', () => {
    const maxCounterScaledTitleFlowHeight = (4 + 24) * 2.2
    expect(CARD_TITLE_FLOW_CLEARANCE).toBeGreaterThanOrEqual(
      maxCounterScaledTitleFlowHeight
    )
    expect(CARD_TILE_ROW_GAP).toBeGreaterThan(CARD_TITLE_FLOW_CLEARANCE)
    // Exact Jimeng 1:1:1 symmetry at max inv-zoom (2.2): outer left pad === middle col gap === outer right pad.
    expect(CARD_TILE_COL_GAP).toBe(
      Math.round(2 * HANDLE_CENTER_OFFSET_PX * MAX_HANDLE_INV_ZOOM)
    )
    expect(GROUP_WRAP_SIDE_PADDING).toBe(CARD_TILE_COL_GAP)
    expect(GROUP_WRAP_SIDE_PADDING).toBeGreaterThan(
      HANDLE_OUTER_RIM_PX * MAX_HANDLE_INV_ZOOM
    )
    // Group header sits above the box (`.cs-group-header`), so top padding only clears row-1 titles.
    expect(GROUP_WRAP_TOP_PADDING).toBeGreaterThan(CARD_TITLE_FLOW_CLEARANCE)
    expect(GROUP_WRAP_TOP_PADDING).toBeLessThanOrEqual(84)
  })

  it('drops partially overlapped groups during marquee selection and keeps only fully enclosed groups', () => {
    const grp = makeNode('grp', 100, 100, 600, 400, 'group')
    const left1 = {
      ...makeNode('l1', 128, 176, 200, 120, 'video'),
      data: { kind: 'video' as const, title: 'l1', groupId: 'grp' },
    }
    const left2 = {
      ...makeNode('l2', 128, 360, 200, 120, 'video'),
      data: { kind: 'video' as const, title: 'l2', groupId: 'grp' },
    }
    const right1 = {
      ...makeNode('r1', 380, 176, 200, 120, 'video'),
      data: { kind: 'video' as const, title: 'r1', groupId: 'grp' },
    }
    const outside = makeNode('out', -200, 176, 200, 120, 'image')
    const all = [grp, left1, left2, right1, outside]

    // Partial marquee hitting left two videos drops the enclosing group.
    expect(
      filterMarqueeSelection(['grp', 'l1', 'l2'], all, {
        left: 80,
        top: 150,
        right: 340,
        bottom: 510,
      })
    ).toEqual(['l1', 'l2'])

    // Partial marquee touching only empty corner of group selects nothing.
    expect(
      filterMarqueeSelection(['grp'], all, {
        left: 80,
        top: 80,
        right: 120,
        bottom: 140,
      })
    ).toEqual([])

    // Partial marquee across outside card + left two group children selects all three cards without the group.
    expect(
      filterMarqueeSelection(['out', 'grp', 'l1', 'l2'], all, {
        left: -210,
        top: 140,
        right: 340,
        bottom: 500,
      })
    ).toEqual(['out', 'l1', 'l2'])

    // Fully enclosed group stays selected and omits redundant child IDs.
    expect(
      filterMarqueeSelection(['grp', 'l1', 'l2', 'r1'], all, {
        left: 90,
        top: 90,
        right: 710,
        bottom: 510,
      })
    ).toEqual(['grp'])

    // Fully enclosed group + outside card selects both cleanly.
    expect(
      filterMarqueeSelection(['out', 'grp', 'l1', 'l2', 'r1'], all, {
        left: -220,
        top: 90,
        right: 710,
        bottom: 510,
      })
    ).toEqual(['out', 'grp'])
  })
})
