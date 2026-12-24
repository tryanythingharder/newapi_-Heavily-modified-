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
// Adapted from Canvas Studio's canvas-store, canvas-workspace and group-geometry.
import { CanvasNodeType, type CanvasConnection, type CanvasNodeData, type Position, type SelectionBox, type ViewportTransform } from "../types";
import type { CanvasPersistedNode } from "../videvo/types";
import { computeSnapGuides, type SnapGuideLine } from "../videvo/lib/snap-guides";
import { CARD_TILE_COL_GAP, CARD_TILE_ROW_GAP, GROUP_WRAP_SIDE_PADDING, GROUP_WRAP_TOP_PADDING, expandGroupToFitMembers, filterMarqueeSelection, getGroupWrapRect, ungroupSelection } from "../videvo/lib/group-geometry";
import { getNodeBounds } from "./canvas-group";

export { snapThresholdForZoom } from "../videvo/lib/snap-guides";

// Only project geometry. Host-only node kinds remain untouched in CanvasProject.
export function canvasGeometry(node: CanvasNodeData): CanvasPersistedNode {
    const { id, position, width, height, title } = node;
    const type = node.type === CanvasNodeType.Group ? "group" : "image";
    return { id, position, width, height, type, data: { kind: type, title, groupId: node.metadata?.groupId } };
}

export type CanvasAlignmentGuides = { lines?: SnapGuideLine[] };
export type CanvasAlignmentContext = { nodes: CanvasPersistedNode[]; moving: CanvasPersistedNode[] };

export function createCanvasAlignmentContext(nodes: CanvasNodeData[], movingIds: Set<string>): CanvasAlignmentContext | null {
    const geometry = nodes.map(canvasGeometry);
    const moving = geometry.filter(node => movingIds.has(node.id));
    return moving.length ? { nodes: geometry, moving } : null;
}

export function calculateCanvasAlignment(context: CanvasAlignmentContext | null, rawOffset: Position, threshold: number) {
    if (!context) return { offset: rawOffset, guides: {} as CanvasAlignmentGuides };
    const moving = context.moving.map(node => ({ ...node, position: { x: node.position.x + rawOffset.x, y: node.position.y + rawOffset.y } }));
    const { dx, dy, guides } = computeSnapGuides(moving, context.nodes, threshold);
    return { offset: { x: rawOffset.x + dx, y: rawOffset.y + dy }, guides: { lines: guides } };
}

export function filterCanvasMarqueeSelection(ids: Set<string>, nodes: CanvasNodeData[], box: SelectionBox) {
    const selected = filterMarqueeSelection(ids, nodes.map(canvasGeometry), {
        left: Math.min(box.startWorldX, box.currentWorldX), top: Math.min(box.startWorldY, box.currentWorldY),
        right: Math.max(box.startWorldX, box.currentWorldX), bottom: Math.max(box.startWorldY, box.currentWorldY),
    });
    return new Set(box.additive ? [...box.initialSelectedNodeIds, ...selected] : selected);
}

export const alignLabels = { row: "排成一行", left: "左对齐成列", center: "水平居中", top: "顶部对齐", grid: "网格排列", distributeX: "水平等距", distributeY: "垂直等距" };
export type CanvasAlignMode = keyof typeof alignLabels;

export function computeAlignedPositions(
  items: CanvasNodeData[],
  mode: CanvasAlignMode,
  originOverride?: { x: number; y: number }
): Map<string, { x: number; y: number }> {
  const positions = new Map<string, { x: number; y: number }>()
  if (items.length < 2) return positions
  const gapX = CARD_TILE_COL_GAP
  const gapY = CARD_TILE_ROW_GAP

  if (mode === 'row') {
    const ordered = [...items].sort((a, b) => a.position.x - b.position.x)
    const baseY =
      originOverride?.y ?? Math.min(...ordered.map((node) => node.position.y))
    let cursorX = originOverride?.x ?? ordered[0]?.position.x ?? 0
    for (const node of ordered) {
      positions.set(node.id, { x: Math.round(cursorX), y: Math.round(baseY) })
      cursorX += node.width + gapX
    }
    return positions
  }

  if (mode === 'left') {
    const ordered = [...items].sort((a, b) => a.position.y - b.position.y)
    const baseX =
      originOverride?.x ?? Math.min(...ordered.map((node) => node.position.x))
    let cursorY = originOverride?.y ?? ordered[0]?.position.y ?? 0
    for (const node of ordered) {
      positions.set(node.id, { x: Math.round(baseX), y: Math.round(cursorY) })
      cursorY += node.height + gapY
    }
    return positions
  }

  if (mode === 'center') {
    const ordered = [...items].sort((a, b) => a.position.y - b.position.y)
    const avgCenterX =
      ordered.reduce((sum, n) => sum + n.position.x + n.width / 2, 0) /
      ordered.length
    for (const node of ordered) {
      positions.set(node.id, {
        x: Math.round(avgCenterX - node.width / 2),
        y: Math.round(node.position.y),
      })
    }
    return positions
  }

  if (mode === 'top') {
    const baseY =
      originOverride?.y ?? Math.min(...items.map((node) => node.position.y))
    for (const node of items) {
      positions.set(node.id, {
        x: Math.round(node.position.x),
        y: Math.round(baseY),
      })
    }
    return positions
  }

  if (mode === 'distributeX' || mode === 'distributeY') {
    if (items.length < 3) return positions
    const axis = mode === 'distributeX' ? 'x' : 'y'
    const dimension = axis === 'x' ? 'width' : 'height'
    const sorted = [...items].sort((a, b) => a.position[axis] - b.position[axis])
    const last = sorted[sorted.length - 1]
    let cursor = sorted[0].position[axis]
    const occupied = sorted.reduce((sum, item) => sum + item[dimension], 0)
    const gap = Math.max(0, (last.position[axis] + last[dimension] - cursor - occupied) / (sorted.length - 1))
    for (const item of sorted) {
      positions.set(item.id, { ...item.position, [axis]: cursor })
      cursor += item[dimension] + gap
    }
    return positions
  }

  // Grid arrangement (up to ceil(sqrt(n)) columns, capped at 4).
  const ordered = [...items].sort(
    (a, b) => a.position.y - b.position.y || a.position.x - b.position.x
  )
  const cols = Math.min(4, Math.max(2, Math.ceil(Math.sqrt(ordered.length))))
  const originX =
    originOverride?.x ?? Math.min(...ordered.map((n) => n.position.x))
  let cursorY =
    originOverride?.y ?? Math.min(...ordered.map((n) => n.position.y))
  for (let i = 0; i < ordered.length; i += cols) {
    const slice = ordered.slice(i, i + cols)
    let cursorX = originX
    let rowH = 0
    for (const node of slice) {
      positions.set(node.id, {
        x: Math.round(cursorX),
        y: Math.round(cursorY),
      })
      cursorX += node.width + gapX
      rowH = Math.max(rowH, node.height)
    }
    cursorY += rowH + gapY
  }
  return positions
}

export function canvasLayoutSelection(nodes: CanvasNodeData[], selected: Set<string>) {
    const group = selected.size === 1 ? nodes.find(node => selected.has(node.id) && node.type === CanvasNodeType.Group) : undefined;
    const items = nodes.filter(node => node.type !== CanvasNodeType.Group && (group ? node.metadata?.groupId === group.id : selected.has(node.id)) && !(node.metadata?.batchRootId && selected.has(node.metadata.batchRootId)));
    return { items, group };
}

export function alignCanvasNodes(nodes: CanvasNodeData[], selected: Set<string>, mode: CanvasAlignMode) {
    const { items, group } = canvasLayoutSelection(nodes, selected);
    const positions = computeAlignedPositions(items, mode, group && { x: group.position.x + GROUP_WRAP_SIDE_PADDING, y: group.position.y + GROUP_WRAP_TOP_PADDING });
    if (!positions.size) return nodes;
    const byId = new Map(nodes.map(node => [node.id, node]));
    for (const node of items) {
        const next = positions.get(node.id);
        if (!next) continue;
        for (const id of node.metadata?.batchChildIds ?? []) {
            const child = byId.get(id);
            if (child) positions.set(id, { x: child.position.x + next.x - node.position.x, y: child.position.y + next.y - node.position.y });
        }
    }
    const moved = nodes.map(node => {
        const position = positions.get(node.id);
        return position ? { ...node, position } : node;
    });
    if (group) {
        const wrap = getGroupWrapRect(moved.filter(node => node.metadata?.groupId === group.id).map(canvasGeometry));
        return moved.map(node => node === group ? { ...node, position: { x: wrap.x, y: wrap.y }, width: wrap.width, height: wrap.height } : node);
    }
    const touched = new Set(items.map(node => node.metadata?.groupId).filter((id): id is string => Boolean(id)));
    if (!touched.size) return moved;
    let geometry = moved.map(canvasGeometry);
    for (const id of touched) geometry = expandGroupToFitMembers(geometry, id);
    return moved.map((node, index) => {
        if (!touched.has(node.id)) return node;
        const { position, width, height } = geometry[index];
        return { ...node, position, width, height };
    });
}

export function ungroupCanvasNodes(nodes: CanvasNodeData[], connections: CanvasConnection[], selected: Set<string>) {
    const result = ungroupSelection(selected, nodes.map(canvasGeometry), connections.map(edge => ({ id: edge.id, source: edge.fromNodeId, target: edge.toNodeId, role: edge.role ?? "reference" })));
    if (!result) return null;
    const byId = new Map(nodes.map(node => [node.id, node]));
    const kept = new Set(result.edges.map(edge => edge.id));
    return {
        nodes: result.nodes.map(({ id, data }) => {
            const node = byId.get(id)!;
            return node.metadata?.groupId === data.groupId ? node : { ...node, metadata: { ...node.metadata, groupId: data.groupId } };
        }),
        connections: connections.filter(edge => kept.has(edge.id)),
        selectedIds: result.selectedIds,
    };
}

export function fitCanvasNodes(nodes: CanvasNodeData[], size: { width: number; height: number }): ViewportTransform | undefined {
    if (!nodes.length || !size.width || !size.height) return;
    const bounds = getNodeBounds(nodes);
    const k = Math.max(0.05, Math.min(1.5, Math.max(1, size.width - 128) / Math.max(1, bounds.right - bounds.left), Math.max(1, size.height - 200) / Math.max(1, bounds.bottom - bounds.top)));
    return { x: (size.width - (bounds.left + bounds.right) * k) / 2, y: (size.height - (bounds.top + bounds.bottom) * k) / 2, k };
}
