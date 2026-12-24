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
import { z } from 'zod'

import {
  CANVAS_SCHEMA_VERSION,
  MAX_NODE_INLINE_REFS,
  MAX_NODE_RESULT_HISTORY,
  type CanvasDocumentV1,
  type CanvasEdgeRole,
  type CanvasInlineRef,
  type CanvasNodeKind,
  type CanvasNodeResultHistoryEntry,
  type CanvasPersistedEdge,
  type CanvasPersistedNode,
  type CanvasStorageLocation,
  type CanvasTextVariant,
} from './types'

export const MAX_CANVAS_NODES = 500
export const MAX_CANVAS_EDGES = 2000
export const MAX_CANVAS_NOTE_LENGTH = 20_000

const FORBIDDEN_MEDIA_URL_PATTERN = /^\s*(?:data|blob):/i
const VALID_NODE_KINDS = new Set<string>([
  'image',
  'video',
  'audio',
  'text',
  'group',
])
const VALID_BACKGROUND_MODES = new Set<string>(['dots', 'lines', 'blank'])

const EDGE_ROLE_PRIORITY: Record<CanvasEdgeRole, number> = {
  first_frame: 3,
  last_frame: 3,
  continuation: 3,
  reference: 2,
  prompt: 1,
}

export function isForbiddenInlineMediaUrl(value: string): boolean {
  return FORBIDDEN_MEDIA_URL_PATTERN.test(value)
}

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i)
    if (code <= 0x1f || code === 0x7f) return true
  }
  return false
}

export function isAllowedPersistedUrl(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed || hasControlChar(trimmed)) return false
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//') && !trimmed.startsWith('/\\')
  }
  if (!/^https?:\/\//i.test(trimmed)) return false
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

function clampTextLength(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text
  const code = text.charCodeAt(maxLen - 1)
  const end = code >= 0xd800 && code <= 0xdbff ? maxLen - 1 : maxLen
  return text.slice(0, end)
}

const persistedUrlSchema = z
  .string()
  .min(1)
  .refine((val) => !isForbiddenInlineMediaUrl(val), {
    message: 'Inline data: or blob: URLs must not be persisted in canvas JSON',
  })
  .refine((val) => isAllowedPersistedUrl(val), {
    message:
      'Persisted media URL must use http://, https://, or a single-slash relative path',
  })

export const canvasViewportSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  zoom: z.number().finite().positive(),
})

export const canvasNodeKindSchema = z.enum([
  'image',
  'video',
  'audio',
  'text',
  'group',
])

export const canvasTextVariantSchema = z.enum(['note', 'script'])

export const canvasStylePresetSchema = z.enum([
  'none',
  'cinematic',
  'anime',
  'cyberpunk',
  'film',
  '3d',
])

export const canvasBackgroundModeSchema = z.enum(['dots', 'lines', 'blank'])

export const canvasTaskStatusSchema = z.enum([
  'idle',
  'queued',
  'running',
  'succeeded',
  'failed',
])

export const canvasBillingStatusSchema = z.enum([
  'estimated',
  'settled',
  'refunded',
  'unrefunded',
  'unknown',
])

export const canvasPickStatusSchema = z.enum(['none', 'pick', 'reject'])

export const canvasEdgeRoleSchema = z.enum([
  'reference',
  'first_frame',
  'last_frame',
  'prompt',
  'continuation',
])

export const canvasGroupColorSchema = z.enum([
  'slate',
  'rose',
  'amber',
  'emerald',
  'sky',
  'violet',
])

export const canvasMediaRefSchema = z.discriminatedUnion('source', [
  z.object({
    source: z.literal('task-artifact'),
    taskId: z.string().min(1),
    artifactKey: z.string().min(1),
    cachedUrl: persistedUrlSchema.optional(),
    mimeType: z.string().optional(),
    fromLibrary: z.boolean().optional(),
  }),
  z.object({
    source: z.literal('local-blob'),
    blobId: z.string().min(1),
    name: z.string(),
    mimeType: z.string(),
    bytes: z.number().nonnegative().finite(),
  }),
  z.object({
    source: z.literal('external-url'),
    url: persistedUrlSchema,
    mimeType: z.string().optional(),
  }),
])

export const canvasGenParamsSchema = z.object({
  kind: z.enum(['v', 'i']),
  groupId: z.string(),
  modelId: z.string(),
  modelName: z.string().optional(),
  mode: z.string(),
  prompt: z.string(),
  negativePrompt: z.string().optional(),
  ratioId: z.string(),
  resolutionId: z.string(),
  duration: z.number().finite().nonnegative(),
  generateAudio: z.boolean(),
  count: z.number().int().positive().max(16),
})

export const canvasInlineRefSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['image', 'video', 'audio']),
  role: z.enum(['reference', 'first_frame', 'last_frame']),
  title: z.string(),
  media: canvasMediaRefSchema,
  thumbnailKey: z.string().optional(),
  naturalWidth: z.number().finite().positive().optional(),
  naturalHeight: z.number().finite().positive().optional(),
  videoDuration: z.number().finite().positive().max(86_400).optional(),
  audioDuration: z.number().finite().nonnegative().optional(),
})

export const canvasNodeResultHistoryEntrySchema = z.object({
  id: z.string().min(1),
  createdAt: z.number().finite().nonnegative(),
  status: z.enum(['succeeded', 'failed']),
  media: canvasMediaRefSchema.optional(),
  mediaExpired: z.boolean().optional(),
  thumbnailKey: z.string().optional(),
  taskId: z.string().optional(),
  error: z.string().optional(),
  refundHint: z.boolean().optional(),
  estimatedCost: z.number().finite().nonnegative().optional(),
  actualQuota: z.number().int().min(0).optional(),
  billingStatus: canvasBillingStatusSchema.optional(),
  naturalWidth: z.number().finite().positive().optional(),
  naturalHeight: z.number().finite().positive().optional(),
  videoDuration: z.number().finite().positive().max(86_400).optional(),
  audioDuration: z.number().finite().nonnegative().optional(),
  genParams: canvasGenParamsSchema.optional(),
})

export const canvasNodeDataSchema = z.object({
  kind: canvasNodeKindSchema,
  title: z.string(),
  groupId: z.string().optional(),
  groupColor: canvasGroupColorSchema.optional(),
  textVariant: canvasTextVariantSchema.optional(),
  text: z.string().max(MAX_CANVAS_NOTE_LENGTH).optional(),
  status: canvasTaskStatusSchema.optional(),
  progress: z.number().finite().min(0).max(100).optional(),
  taskId: z.string().optional(),
  clientRequestId: z.string().max(128).optional(),
  error: z.string().optional(),
  refundHint: z.boolean().optional(),
  estimatedCost: z.number().finite().nonnegative().optional(),
  actualQuota: z.number().int().min(0).optional(),
  billingStatus: canvasBillingStatusSchema.optional(),
  mediaExpired: z.boolean().optional(),
  media: canvasMediaRefSchema.optional(),
  thumbnailKey: z.string().optional(),
  naturalWidth: z.number().finite().positive().optional(),
  naturalHeight: z.number().finite().positive().optional(),
  audioDuration: z.number().finite().nonnegative().optional(),
  videoDuration: z.number().finite().positive().max(86_400).optional(),
  pickStatus: canvasPickStatusSchema.optional(),
  stylePreset: canvasStylePresetSchema.optional(),
  startedAt: z.number().finite().positive().optional(),
  genParams: canvasGenParamsSchema.optional(),
  inlineRefs: z
    .array(canvasInlineRefSchema)
    .max(MAX_NODE_INLINE_REFS)
    .optional(),
  refOrder: z
    .array(z.string().min(1))
    .max(MAX_NODE_INLINE_REFS * 2)
    .optional(),
  resultHistory: z
    .array(canvasNodeResultHistoryEntrySchema)
    .max(MAX_NODE_RESULT_HISTORY)
    .optional(),
})

export const canvasPersistedNodeSchema = z.object({
  id: z.string().min(1),
  type: canvasNodeKindSchema,
  position: z.object({
    x: z.number().finite(),
    y: z.number().finite(),
  }),
  width: z.number().finite().positive(),
  height: z.number().finite().positive(),
  data: canvasNodeDataSchema,
})

export const canvasPersistedEdgeSchema = z.object({
  id: z.string().min(1),
  source: z.string().min(1),
  target: z.string().min(1),
  role: canvasEdgeRoleSchema,
})

export const canvasStorageLocationSchema = z.enum(['cloud', 'local'])

export const canvasDocumentV1Schema = z.object({
  schemaVersion: z.literal(CANVAS_SCHEMA_VERSION),
  version: z.number().int().min(1).optional(),
  storageLocation: canvasStorageLocationSchema.optional(),
  id: z.string().min(1),
  title: z.string().min(1),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  backgroundMode: canvasBackgroundModeSchema,
  stylePreset: canvasStylePresetSchema.optional(),
  viewport: canvasViewportSchema,
  nodes: z.array(canvasPersistedNodeSchema).max(MAX_CANVAS_NODES),
  edges: z.array(canvasPersistedEdgeSchema).max(MAX_CANVAS_EDGES),
})

export type ParsedCanvasDocumentV1 = z.infer<typeof canvasDocumentV1Schema>

export function createId(prefix: string): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return `${prefix}_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

export function createEmptyCanvasDocument(
  title: string,
  storageLocation: CanvasStorageLocation = 'cloud'
): CanvasDocumentV1 {
  const now = new Date().toISOString()
  return {
    schemaVersion: CANVAS_SCHEMA_VERSION,
    id: createId('proj'),
    title: title.trim() || 'Untitled Project',
    storageLocation,
    createdAt: now,
    updatedAt: now,
    backgroundMode: 'dots',
    stylePreset: 'none',
    viewport: { x: 120, y: 80, zoom: 1 },
    nodes: [],
    edges: [],
  }
}

/**
 * Strips dangling/invalid edges and group pointers, deduplicates node IDs,
 * edge IDs, and `source => target` pairs (preferring `first_frame` /
 * `last_frame` / `continuation` over `reference` / `prompt`), clamps note text
 * length, enforces graph limits, and rejects forbidden or unsafe media URLs.
 */
export function sanitizeAndValidateDocument(
  doc: CanvasDocumentV1
): CanvasDocumentV1 {
  const uniqueRawNodes: CanvasPersistedNode[] = []
  const seenNodeIds = new Set<string>()
  for (const node of doc.nodes) {
    if (!node.id || seenNodeIds.has(node.id)) continue
    seenNodeIds.add(node.id)
    uniqueRawNodes.push(node)
  }

  if (uniqueRawNodes.length > MAX_CANVAS_NODES) {
    throw new Error('CANVAS_NODE_LIMIT_EXCEEDED')
  }

  const groupIds = new Set<string>()
  const nodeTypeById = new Map<string, CanvasNodeKind>()
  for (const node of uniqueRawNodes) {
    nodeTypeById.set(node.id, node.type)
    if (node.type === 'group') groupIds.add(node.id)
  }

  const nodes: CanvasPersistedNode[] = uniqueRawNodes.map((node) => {
    const validGroupId =
      node.type !== 'group' &&
      node.data.groupId &&
      groupIds.has(node.data.groupId)
        ? node.data.groupId
        : undefined
    const media = node.data.media
    if (
      media?.source === 'task-artifact' &&
      media.cachedUrl &&
      isForbiddenInlineMediaUrl(media.cachedUrl)
    ) {
      throw new Error('CANVAS_INLINE_MEDIA_FORBIDDEN')
    }
    if (
      media?.source === 'external-url' &&
      isForbiddenInlineMediaUrl(media.url)
    ) {
      throw new Error('CANVAS_INLINE_MEDIA_FORBIDDEN')
    }

    let resultHistory: CanvasNodeResultHistoryEntry[] | undefined
    if (Array.isArray(node.data.resultHistory) && node.data.resultHistory.length > 0) {
      const seenHistoryIds = new Set<string>()
      const deduped: CanvasNodeResultHistoryEntry[] = []
      for (const entry of node.data.resultHistory) {
        if (!entry.id || seenHistoryIds.has(entry.id)) continue
        const entryMedia = entry.media
        if (
          entryMedia?.source === 'task-artifact' &&
          entryMedia.cachedUrl &&
          isForbiddenInlineMediaUrl(entryMedia.cachedUrl)
        ) {
          throw new Error('CANVAS_INLINE_MEDIA_FORBIDDEN')
        }
        if (
          entryMedia?.source === 'external-url' &&
          isForbiddenInlineMediaUrl(entryMedia.url)
        ) {
          throw new Error('CANVAS_INLINE_MEDIA_FORBIDDEN')
        }
        seenHistoryIds.add(entry.id)
        deduped.push(entry)
        if (deduped.length >= MAX_NODE_RESULT_HISTORY) break
      }
      if (deduped.length > 0) {
        resultHistory = deduped
      }
    }

    let inlineRefs: CanvasInlineRef[] | undefined
    if (Array.isArray(node.data.inlineRefs) && node.data.inlineRefs.length > 0) {
      const seenInlineIds = new Set<string>()
      const dedupedRefs: CanvasInlineRef[] = []
      for (const ref of node.data.inlineRefs) {
        if (!ref.id || seenInlineIds.has(ref.id)) continue
        if (
          ref.media.source === 'task-artifact' &&
          ref.media.cachedUrl &&
          isForbiddenInlineMediaUrl(ref.media.cachedUrl)
        ) {
          throw new Error('CANVAS_INLINE_MEDIA_FORBIDDEN')
        }
        if (
          ref.media.source === 'external-url' &&
          isForbiddenInlineMediaUrl(ref.media.url)
        ) {
          throw new Error('CANVAS_INLINE_MEDIA_FORBIDDEN')
        }
        seenInlineIds.add(ref.id)
        dedupedRefs.push(ref)
        if (dedupedRefs.length >= MAX_NODE_INLINE_REFS) break
      }
      if (dedupedRefs.length > 0) {
        inlineRefs = dedupedRefs
      }
    }

    let refOrder: string[] | undefined
    if (Array.isArray(node.data.refOrder) && node.data.refOrder.length > 0) {
      const seenKeys = new Set<string>()
      const cleanOrder: string[] = []
      for (const key of node.data.refOrder) {
        if (typeof key !== 'string' || !key || seenKeys.has(key)) continue
        seenKeys.add(key)
        cleanOrder.push(key)
        if (cleanOrder.length >= MAX_NODE_INLINE_REFS * 2) break
      }
      if (cleanOrder.length > 0) {
        refOrder = cleanOrder
      }
    }

    const clampedText =
      typeof node.data.text === 'string'
        ? clampTextLength(node.data.text, MAX_CANVAS_NOTE_LENGTH)
        : node.data.text

    return {
      ...node,
      data: {
        ...node.data,
        kind: node.type,
        groupId: validGroupId,
        text: clampedText,
        inlineRefs,
        refOrder,
        resultHistory,
      },
    }
  })

  const edges: CanvasPersistedEdge[] = []
  const seenEdgeIds = new Set<string>()
  const pairIndexByKey = new Map<string, number>()

  for (const edge of doc.edges) {
    if (!edge.id || edge.source === edge.target) continue
    const sourceType = nodeTypeById.get(edge.source)
    const targetType = nodeTypeById.get(edge.target)
    if (
      !sourceType ||
      !targetType ||
      targetType === 'group' ||
      targetType === 'audio' ||
      (sourceType === 'audio' && targetType === 'image')
    ) {
      continue
    }

    const pairKey = `${edge.source}=>${edge.target}`
    const existingIndex = pairIndexByKey.get(pairKey)
    if (existingIndex !== undefined) {
      const existingEdge = edges[existingIndex]
      if (!existingEdge) continue
      const nextPriority = EDGE_ROLE_PRIORITY[edge.role] ?? 0
      const prevPriority = EDGE_ROLE_PRIORITY[existingEdge.role] ?? 0
      if (
        nextPriority > prevPriority &&
        (!seenEdgeIds.has(edge.id) || existingEdge.id === edge.id)
      ) {
        seenEdgeIds.delete(existingEdge.id)
        seenEdgeIds.add(edge.id)
        edges[existingIndex] = edge
      }
      continue
    }

    if (seenEdgeIds.has(edge.id)) continue
    seenEdgeIds.add(edge.id)
    pairIndexByKey.set(pairKey, edges.length)
    edges.push(edge)
  }

  if (edges.length > MAX_CANVAS_EDGES) {
    throw new Error('CANVAS_EDGE_LIMIT_EXCEEDED')
  }

  const parsed = canvasDocumentV1Schema.parse({
    ...doc,
    schemaVersion: CANVAS_SCHEMA_VERSION,
    stylePreset: doc.stylePreset ?? 'none',
    nodes,
    edges,
  })
  return parsed
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function toFiniteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function toOptionalFinitePositive(
  value: unknown,
  max?: number
): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return undefined
  }
  if (max !== undefined && value > max) return undefined
  return value
}

function toOptionalFiniteNonNegative(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return undefined
  }
  return value
}

function toOptionalNonEmptyString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed ? trimmed : undefined
}

function normalizeRawMedia(rawMedia: unknown): unknown {
  if (rawMedia === null || rawMedia === undefined) return undefined
  if (!isPlainRecord(rawMedia)) return rawMedia

  if (rawMedia.source === 'task-artifact') {
    let cachedUrl: unknown = rawMedia.cachedUrl
    if (cachedUrl === null) {
      cachedUrl = undefined
    } else if (typeof cachedUrl === 'string') {
      const trimmed = cachedUrl.trim()
      cachedUrl = trimmed ? trimmed : undefined
    }
    return {
      ...rawMedia,
      cachedUrl,
      mimeType: toOptionalNonEmptyString(rawMedia.mimeType),
      fromLibrary: rawMedia.fromLibrary === true ? true : undefined,
    }
  }

  if (rawMedia.source === 'external-url') {
    if (rawMedia.url === null || rawMedia.url === undefined) {
      return undefined
    }
    if (typeof rawMedia.url === 'string') {
      const trimmed = rawMedia.url.trim()
      if (!trimmed) return undefined
      return {
        ...rawMedia,
        url: trimmed,
        mimeType: toOptionalNonEmptyString(rawMedia.mimeType),
      }
    }
    return rawMedia
  }

  if (rawMedia.source === 'local-blob') {
    const bytes =
      typeof rawMedia.bytes === 'number' &&
      Number.isFinite(rawMedia.bytes) &&
      rawMedia.bytes >= 0
        ? rawMedia.bytes
        : 0
    return { ...rawMedia, bytes }
  }

  return rawMedia
}

function normalizeRawGenParams(raw: unknown): unknown {
  if (raw === null || raw === undefined) return undefined
  if (!isPlainRecord(raw)) return raw
  const countVal =
    typeof raw.count === 'number' && Number.isFinite(raw.count)
      ? Math.min(16, Math.max(1, Math.round(raw.count)))
      : 1
  return {
    ...raw,
    modelName: raw.modelName === null ? undefined : raw.modelName,
    negativePrompt:
      raw.negativePrompt === null ? undefined : raw.negativePrompt,
    duration: toOptionalFiniteNonNegative(raw.duration) ?? 0,
    count: countVal,
  }
}

function normalizeRawResultHistory(raw: unknown): unknown {
  if (raw === null || raw === undefined) return undefined
  if (!Array.isArray(raw)) return undefined
  const out: unknown[] = []
  for (const item of raw) {
    if (!isPlainRecord(item)) continue
    const id = toOptionalNonEmptyString(item.id)
    const status =
      item.status === 'succeeded' || item.status === 'failed'
        ? item.status
        : undefined
    if (!id || !status) continue
    const rawQuota = toOptionalFiniteNonNegative(item.actualQuota)
    out.push({
      ...item,
      id,
      status,
      createdAt: toOptionalFiniteNonNegative(item.createdAt) ?? 0,
      media: normalizeRawMedia(item.media),
      mediaExpired:
        typeof item.mediaExpired === 'boolean' ? item.mediaExpired : undefined,
      thumbnailKey: toOptionalNonEmptyString(item.thumbnailKey),
      taskId: toOptionalNonEmptyString(item.taskId),
      error: typeof item.error === 'string' ? item.error : undefined,
      refundHint:
        typeof item.refundHint === 'boolean' ? item.refundHint : undefined,
      estimatedCost: toOptionalFiniteNonNegative(item.estimatedCost),
      actualQuota: rawQuota !== undefined ? Math.round(rawQuota) : undefined,
      billingStatus:
        item.billingStatus === null ? undefined : item.billingStatus,
      naturalWidth: toOptionalFinitePositive(item.naturalWidth),
      naturalHeight: toOptionalFinitePositive(item.naturalHeight),
      videoDuration: toOptionalFinitePositive(item.videoDuration, 86_400),
      audioDuration: toOptionalFiniteNonNegative(item.audioDuration),
      genParams: normalizeRawGenParams(item.genParams),
    })
    if (out.length >= MAX_NODE_RESULT_HISTORY) break
  }
  return out.length > 0 ? out : undefined
}

function normalizeRawNode(rawNode: unknown): unknown {
  if (!isPlainRecord(rawNode)) return rawNode

  const validKind: CanvasNodeKind | undefined =
    typeof rawNode.type === 'string' && VALID_NODE_KINDS.has(rawNode.type)
      ? (rawNode.type as CanvasNodeKind)
      : undefined
  const rawData = isPlainRecord(rawNode.data) ? rawNode.data : undefined
  const textVariant: CanvasTextVariant | undefined =
    rawData?.textVariant === 'note' || rawData?.textVariant === 'script'
      ? rawData.textVariant
      : undefined
  const fallbackSize = defaultNodeSize(validKind ?? 'image', textVariant)

  const rawPos = isPlainRecord(rawNode.position) ? rawNode.position : undefined
  const position = {
    x: toFiniteNumber(rawPos?.x, 0),
    y: toFiniteNumber(rawPos?.y, 0),
  }
  const width = toOptionalFinitePositive(rawNode.width) ?? fallbackSize.width
  const height = toOptionalFinitePositive(rawNode.height) ?? fallbackSize.height

  if (!rawData) {
    return { ...rawNode, position, width, height }
  }

  let progress: number | undefined
  if (
    typeof rawData.progress === 'number' &&
    Number.isFinite(rawData.progress)
  ) {
    progress = Math.min(100, Math.max(0, rawData.progress))
  }

  const rawQuota = toOptionalFiniteNonNegative(rawData.actualQuota)
  const actualQuota = rawQuota !== undefined ? Math.round(rawQuota) : undefined

  const genParams = normalizeRawGenParams(rawData.genParams)

  const normalizedData: Record<string, unknown> = {
    ...rawData,
    kind: rawData.kind ?? validKind,
    title: typeof rawData.title === 'string' ? rawData.title : '',
    groupId: toOptionalNonEmptyString(rawData.groupId),
    groupColor: rawData.groupColor === null ? undefined : rawData.groupColor,
    textVariant: rawData.textVariant === null ? undefined : rawData.textVariant,
    text:
      typeof rawData.text === 'string'
        ? clampTextLength(rawData.text, MAX_CANVAS_NOTE_LENGTH)
        : undefined,
    status: rawData.status === null ? undefined : rawData.status,
    progress,
    taskId: toOptionalNonEmptyString(rawData.taskId),
    clientRequestId: toOptionalNonEmptyString(rawData.clientRequestId),
    error: typeof rawData.error === 'string' ? rawData.error : undefined,
    refundHint:
      typeof rawData.refundHint === 'boolean' ? rawData.refundHint : undefined,
    estimatedCost: toOptionalFiniteNonNegative(rawData.estimatedCost),
    actualQuota,
    billingStatus:
      rawData.billingStatus === null ? undefined : rawData.billingStatus,
    mediaExpired:
      typeof rawData.mediaExpired === 'boolean'
        ? rawData.mediaExpired
        : undefined,
    media: normalizeRawMedia(rawData.media),
    thumbnailKey: toOptionalNonEmptyString(rawData.thumbnailKey),
    naturalWidth: toOptionalFinitePositive(rawData.naturalWidth),
    naturalHeight: toOptionalFinitePositive(rawData.naturalHeight),
    audioDuration: toOptionalFiniteNonNegative(rawData.audioDuration),
    videoDuration: toOptionalFinitePositive(rawData.videoDuration, 86_400),
    pickStatus: rawData.pickStatus === null ? undefined : rawData.pickStatus,
    stylePreset:
      rawData.stylePreset === null || rawData.stylePreset === ''
        ? undefined
        : rawData.stylePreset,
    startedAt: toOptionalFinitePositive(rawData.startedAt),
    genParams,
    refOrder: Array.isArray(rawData.refOrder)
      ? rawData.refOrder
          .filter((item): item is string => typeof item === 'string' && item.length > 0)
          .slice(0, MAX_NODE_INLINE_REFS * 2)
      : undefined,
    resultHistory: normalizeRawResultHistory(rawData.resultHistory),
  }

  return {
    ...rawNode,
    position,
    width,
    height,
    data: normalizedData,
  }
}

function normalizeRawCanvasDocument(
  record: Record<string, unknown>
): Record<string, unknown> {
  const now = new Date().toISOString()
  const rawTitle = typeof record.title === 'string' ? record.title.trim() : ''
  const rawCreatedAt =
    typeof record.createdAt === 'string' ? record.createdAt.trim() : ''
  const rawUpdatedAt =
    typeof record.updatedAt === 'string' ? record.updatedAt.trim() : ''
  const rawBg = record.backgroundMode
  const backgroundMode =
    typeof rawBg === 'string' && VALID_BACKGROUND_MODES.has(rawBg)
      ? rawBg
      : 'dots'
  const stylePreset =
    record.stylePreset === null || record.stylePreset === ''
      ? undefined
      : record.stylePreset
  const storageLocation =
    record.storageLocation === 'local' || record.storageLocation === 'cloud'
      ? record.storageLocation
      : undefined
  const rawVersion = toOptionalFinitePositive(record.version)
  const version =
    rawVersion !== undefined && Math.trunc(rawVersion) >= 1
      ? Math.trunc(rawVersion)
      : undefined

  const rawViewport = isPlainRecord(record.viewport)
    ? record.viewport
    : undefined
  const viewport = {
    x: toFiniteNumber(rawViewport?.x, 0),
    y: toFiniteNumber(rawViewport?.y, 0),
    zoom: toOptionalFinitePositive(rawViewport?.zoom) ?? 1,
  }

  const nodes = Array.isArray(record.nodes)
    ? record.nodes.map(normalizeRawNode)
    : record.nodes

  return {
    ...record,
    version,
    storageLocation,
    title: rawTitle || 'Untitled Project',
    createdAt: rawCreatedAt || now,
    updatedAt: rawUpdatedAt || rawCreatedAt || now,
    backgroundMode,
    stylePreset,
    viewport,
    nodes,
  }
}

/**
 * Entry point for upgrading stored documents across schema versions.
 * Runs tolerant field normalization before strict Zod validation so minor
 * dirty fields do not silently discard an entire project document.
 */
export function migrateCanvasDocument(raw: unknown): CanvasDocumentV1 {
  if (!raw || typeof raw !== 'object') {
    throw new Error('CANVAS_DOCUMENT_INVALID')
  }
  const record = raw as Record<string, unknown>
  if (record.schemaVersion === CANVAS_SCHEMA_VERSION) {
    const normalized = normalizeRawCanvasDocument(record)
    const parsed = canvasDocumentV1Schema.parse(normalized)
    return sanitizeAndValidateDocument(parsed)
  }
  throw new Error(
    `CANVAS_SCHEMA_UNSUPPORTED:${String(record.schemaVersion ?? 'unknown')}`
  )
}

export function serializeDocumentBackup(doc: CanvasDocumentV1): string {
  const clean = sanitizeAndValidateDocument(doc)
  return `${JSON.stringify(clean, null, 2)}\n`
}

export function parseDocumentBackup(rawText: string): CanvasDocumentV1 {
  let parsed: unknown
  try {
    parsed = JSON.parse(rawText)
  } catch {
    throw new Error('CANVAS_DOCUMENT_INVALID')
  }
  const migrated = migrateCanvasDocument(parsed)
  const now = new Date().toISOString()
  return {
    ...migrated,
    id: createId('proj'),
    createdAt: now,
    updatedAt: now,
  }
}

export function defaultNodeSize(
  kind: CanvasNodeKind,
  textVariant?: CanvasTextVariant
): {
  width: number
  height: number
} {
  if (kind === 'video') return { width: 533, height: 300 }
  if (kind === 'image') return { width: 300, height: 300 }
  if (kind === 'audio') return { width: 332, height: 118 }
  if (kind === 'text') {
    return textVariant === 'script'
      ? { width: 340, height: 300 }
      : { width: 300, height: 240 }
  }
  return { width: 700, height: 440 }
}
