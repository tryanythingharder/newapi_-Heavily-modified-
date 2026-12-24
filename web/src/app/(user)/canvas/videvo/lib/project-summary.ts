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
// Extracted summary helpers only. Persistence belongs to the host.
import type { CanvasDocumentV1, CanvasProjectCardSummary } from '../types'
export function collectReferencedStorageKeys(projects: CanvasDocumentV1[]): {
  blobIds: Set<string>
  thumbKeys: Set<string>
} {
  const blobIds = new Set<string>()
  const thumbKeys = new Set<string>()
  for (const project of projects) {
    for (const node of project.nodes) {
      if (node.data.media?.source === 'local-blob') {
        blobIds.add(node.data.media.blobId)
      }
      if (node.data.thumbnailKey) {
        thumbKeys.add(node.data.thumbnailKey)
      }
      for (const entry of node.data.resultHistory ?? []) {
        if (entry.media?.source === 'local-blob') {
          blobIds.add(entry.media.blobId)
        }
        if (entry.thumbnailKey) {
          thumbKeys.add(entry.thumbnailKey)
        }
      }
      for (const ref of node.data.inlineRefs ?? []) {
        if (ref.media.source === 'local-blob') {
          blobIds.add(ref.media.blobId)
        }
        if (ref.thumbnailKey) {
          thumbKeys.add(ref.thumbnailKey)
        }
      }
    }
  }
  return { blobIds, thumbKeys }
}

const MINI_MAP_WIDTH = 320
const MINI_MAP_HEIGHT = 200
const MINI_MAP_PAD_X = 40
const MINI_MAP_PAD_Y = 34
const MAX_SUMMARY_COVERS = 4
const MAX_MINI_NODES = 18
const MAX_MINI_EDGES = 24

function trimPreviewSnippet(raw: string | undefined): string | undefined {
  if (!raw) return undefined
  const clean = raw.replaceAll(/\s+/g, ' ').trim()
  if (!clean) return undefined
  const chars = [...clean]
  if (chars.length <= 84) return clean
  return `${chars.slice(0, 84).join('').trim()}…`
}

export function buildProjectCardSummary(
  doc: CanvasDocumentV1
): CanvasProjectCardSummary {
  let imageCount = 0
  let videoCount = 0
  let audioCount = 0
  let textCount = 0
  let textSnippet: string | undefined
  let promptSnippet: string | undefined
  const coverItems: CanvasProjectCardSummary['coverItems'] = []

  for (const node of doc.nodes) {
    if (node.type === 'image') imageCount += 1
    else if (node.type === 'video') videoCount += 1
    else if (node.type === 'audio') audioCount += 1
    else if (node.type === 'text') textCount += 1

    if (!textSnippet && node.type === 'text') {
      textSnippet = trimPreviewSnippet(node.data.text)
    }
    if (!promptSnippet && (node.type === 'image' || node.type === 'video')) {
      promptSnippet = trimPreviewSnippet(node.data.genParams?.prompt)
    }

    if (coverItems.length >= MAX_SUMMARY_COVERS || node.data.mediaExpired) {
      continue
    }

    if (node.type === 'image' && node.data.media) {
      if (
        node.data.media.source === 'task-artifact' &&
        node.data.media.cachedUrl
      ) {
        coverItems.push({
          id: node.id,
          kind: 'image',
          url: node.data.media.cachedUrl,
        })
      } else if (node.data.media.source === 'external-url') {
        coverItems.push({
          id: node.id,
          kind: 'image',
          url: node.data.media.url,
        })
      } else if (node.data.media.source === 'local-blob') {
        coverItems.push({
          id: node.id,
          kind: 'image',
          blobId: node.data.media.blobId,
        })
      }
    } else if (node.type === 'video' && node.data.thumbnailKey) {
      coverItems.push({
        id: node.id,
        kind: 'video',
        thumbKey: node.data.thumbnailKey,
      })
    }
  }

  const miniNodes: CanvasProjectCardSummary['miniNodes'] = []
  const miniEdges: CanvasProjectCardSummary['miniEdges'] = []
  const sampledNodes = doc.nodes.slice(0, MAX_MINI_NODES)
  if (sampledNodes.length > 0) {
    let minX = Number.POSITIVE_INFINITY
    let minY = Number.POSITIVE_INFINITY
    let maxX = Number.NEGATIVE_INFINITY
    let maxY = Number.NEGATIVE_INFINITY
    for (const node of sampledNodes) {
      const w = Math.max(80, node.width || 240)
      const h = Math.max(60, node.height || 160)
      minX = Math.min(minX, node.position.x)
      minY = Math.min(minY, node.position.y)
      maxX = Math.max(maxX, node.position.x + w)
      maxY = Math.max(maxY, node.position.y + h)
    }

    const spanX = Math.max(480, maxX - minX)
    const spanY = Math.max(300, maxY - minY)
    const innerW = MINI_MAP_WIDTH - MINI_MAP_PAD_X * 2
    const innerH = MINI_MAP_HEIGHT - MINI_MAP_PAD_Y * 2
    const scale = Math.min(innerW / spanX, innerH / spanY, 0.2)
    const contentW = (maxX - minX) * scale
    const contentH = (maxY - minY) * scale
    const offsetX = (MINI_MAP_WIDTH - contentW) / 2
    const offsetY = (MINI_MAP_HEIGHT - contentH) / 2

    const rectById = new Map<
      string,
      { x: number; y: number; w: number; h: number }
    >()
    const ordered = [
      ...sampledNodes.filter((n) => n.type === 'group'),
      ...sampledNodes.filter((n) => n.type !== 'group'),
    ]
    for (const node of ordered) {
      const rawW = Math.max(80, node.width || 240)
      const rawH = Math.max(60, node.height || 160)
      const w = Math.max(18, Math.round(rawW * scale * 10) / 10)
      const h = Math.max(14, Math.round(rawH * scale * 10) / 10)
      const x =
        Math.round(((node.position.x - minX) * scale + offsetX) * 10) / 10
      const y =
        Math.round(((node.position.y - minY) * scale + offsetY) * 10) / 10
      rectById.set(node.id, { x, y, w, h })
      miniNodes.push({
        id: node.id,
        kind: node.type,
        x,
        y,
        w,
        h,
        hasMedia: Boolean(node.data.media) && !node.data.mediaExpired,
      })
    }

    for (const edge of doc.edges) {
      if (miniEdges.length >= MAX_MINI_EDGES) break
      const src = rectById.get(edge.source)
      const dst = rectById.get(edge.target)
      if (!src || !dst) continue
      miniEdges.push({
        id: edge.id,
        x1: Math.round((src.x + src.w) * 10) / 10,
        y1: Math.round((src.y + src.h / 2) * 10) / 10,
        x2: Math.round(dst.x * 10) / 10,
        y2: Math.round((dst.y + dst.h / 2) * 10) / 10,
      })
    }
  }

  const firstCover = coverItems[0]
  return {
    id: doc.id,
    title: doc.title,
    storageLocation: doc.storageLocation ?? 'cloud',
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    nodeCount: doc.nodes.length,
    imageCount,
    videoCount,
    audioCount,
    textCount,
    edgeCount: doc.edges.length,
    coverUrl: firstCover?.url,
    coverThumbKey: firstCover?.thumbKey,
    coverBlobId: firstCover?.blobId,
    coverItems,
    previewSnippet: textSnippet ?? promptSnippet,
    miniNodes,
    miniEdges,
  }
}
