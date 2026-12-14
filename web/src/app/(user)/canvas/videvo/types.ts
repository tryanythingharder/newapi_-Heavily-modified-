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
import type { Edge, Node } from '@xyflow/react'

export const CANVAS_SCHEMA_VERSION = 1 as const

export type CanvasNodeKind = 'image' | 'video' | 'audio' | 'text' | 'group'

export type CanvasTextVariant = 'note' | 'script'

export type CanvasStylePreset =
  | 'none'
  | 'cinematic'
  | 'anime'
  | 'cyberpunk'
  | 'film'
  | '3d'

export type CanvasBackgroundMode = 'dots' | 'lines' | 'blank'

export type CanvasToolMode = 'pan' | 'select'

export type CanvasWheelMode = 'zoom' | 'pan'

export type CanvasSaveStatus = 'saved' | 'pending' | 'saving' | 'error' | 'conflict'

export type CanvasStorageLocation = 'cloud' | 'local'

export type CanvasMigrationProgress = {
  projectId: string
  from: CanvasStorageLocation
  to: CanvasStorageLocation
  phase: 'preparing' | 'transferring' | 'finalizing'
  completed: number
  total: number
  bytesTransferred: number
  totalBytes: number
}

export type CanvasBillingStatus =
  | 'estimated'
  | 'settled'
  | 'refunded'
  | 'unrefunded'
  | 'unknown'

export type CanvasPickStatus = 'none' | 'pick' | 'reject'

export type CanvasTaskStatus =
  | 'idle'
  | 'queued'
  | 'running'
  | 'succeeded'
  | 'failed'

export type CanvasEdgeRole =
  | 'reference'
  | 'first_frame'
  | 'last_frame'
  | 'prompt'
  | 'continuation'

export type CanvasInlineRefKind = 'image' | 'video' | 'audio'

export type CanvasInlineRefRole = 'reference' | 'first_frame' | 'last_frame'

export type CanvasInlineRef = {
  id: string
  kind: CanvasInlineRefKind
  role: CanvasInlineRefRole
  title: string
  media: CanvasMediaRef
  thumbnailKey?: string
  naturalWidth?: number
  naturalHeight?: number
  videoDuration?: number
  audioDuration?: number
}

export type CanvasRefTargetCaps = {
  supportsImage: boolean
  supportsVideo: boolean
  supportsAudio: boolean
  maxImages?: number
  maxVideos?: number
  maxAudios?: number
  maxTotal?: number
}

export type CanvasRefTargetContext = {
  role?: CanvasInlineRefRole
  caps?: CanvasRefTargetCaps
  replace?: {
    sourceKind: 'edge' | 'inline'
    refId: string
  }
}

export type CanvasGroupColor =
  | 'slate'
  | 'rose'
  | 'amber'
  | 'emerald'
  | 'sky'
  | 'violet'

export type CanvasTemplateId =
  | 'video-storyboard'
  | 'image-compare'
  | 'script-breakdown'

export type CanvasViewport = {
  x: number
  y: number
  zoom: number
}

/**
 * Persistent media reference stored in project JSON.
 * Inline `data:` base64 strings and transient `blob:` URLs are forbidden here;
 * local uploads, captured frames, and inline fallbacks live as binary Blobs
 * inside the separate IndexedDB `media_blobs` store.
 */
export type CanvasMediaRef =
  | {
      source: 'task-artifact'
      taskId: string
      artifactKey: string
      cachedUrl?: string
      mimeType?: string
      /** Cloud Library items pulled into a local canvas localize to disk without server ephemeral ack. */
      fromLibrary?: boolean
    }
  | {
      source: 'local-blob'
      blobId: string
      name: string
      mimeType: string
      bytes: number
    }
  | {
      source: 'external-url'
      url: string
      mimeType?: string
    }

export type CanvasGenParams = {
  kind: 'v' | 'i'
  groupId: string
  modelId: string
  modelName?: string
  mode: string
  prompt: string
  negativePrompt?: string
  ratioId: string
  resolutionId: string
  duration: number
  generateAudio: boolean
  count: number
}

export type CanvasNodeData = {
  kind: CanvasNodeKind
  title: string
  /** Optional flat grouping link for drag-with-group and auto-expand math. */
  groupId?: string
  groupColor?: CanvasGroupColor
  /** Short note vs long 20,000-char novel/script input card. */
  textVariant?: CanvasTextVariant
  /** Inline note / script text for `text` nodes. */
  text?: string
  /** Generation status for `image` / `video` nodes. */
  status?: CanvasTaskStatus
  progress?: number
  taskId?: string
  /** Client-generated idempotency key minted before POST so interrupted submissions can reattach. */
  clientRequestId?: string
  error?: string
  refundHint?: boolean
  estimatedCost?: number
  /** Authoritative settled/refunded quota points reported by `/api/task/self`. */
  actualQuota?: number
  /** Distinction between reserved estimate, settled charge, verified refund, and unknown state. */
  billingStatus?: CanvasBillingStatus
  /** Epoch ms when the current task started queued/running (for elapsed timer display). */
  startedAt?: number
  /** Shot curation marker for compare/filtering (`pick` star vs `reject` dim). */
  pickStatus?: CanvasPickStatus
  /** Optional per-card style preset override; `undefined` inherits the canvas-level preset. */
  stylePreset?: CanvasStylePreset
  /** True when the remote artifact URL failed to load even after refresh. */
  mediaExpired?: boolean
  media?: CanvasMediaRef
  /** Key in IndexedDB `thumbnails` store for resting static video covers. */
  thumbnailKey?: string
  naturalWidth?: number
  naturalHeight?: number
  /** Video clip duration in seconds for `per_second` reference-video billing. */
  videoDuration?: number
  /** Audio clip duration in seconds for `audio` asset nodes. */
  audioDuration?: number
  genParams?: CanvasGenParams
  /** Card-local reference attachments uploaded or picked from Library without spawning canvas nodes. */
  inlineRefs?: CanvasInlineRef[]
  /** Explicit drag-reordered reference sequence (`edge:<edgeId>` / `inline:<refId>`). */
  refOrder?: string[]
  /** Archived prior generation results kept when regenerating a card in place (newest first). */
  resultHistory?: CanvasNodeResultHistoryEntry[]
}

export const MAX_NODE_INLINE_REFS = 80

export const MAX_NODE_RESULT_HISTORY = 16

export type CanvasNodeResultHistoryEntry = {
  id: string
  /** Epoch ms when this version was generated or archived. */
  createdAt: number
  status: 'succeeded' | 'failed'
  media?: CanvasMediaRef
  mediaExpired?: boolean
  thumbnailKey?: string
  taskId?: string
  error?: string
  refundHint?: boolean
  estimatedCost?: number
  actualQuota?: number
  billingStatus?: CanvasBillingStatus
  naturalWidth?: number
  naturalHeight?: number
  videoDuration?: number
  audioDuration?: number
  genParams?: CanvasGenParams
}

export type CanvasPersistedNode = {
  id: string
  type: CanvasNodeKind
  position: { x: number; y: number }
  width: number
  height: number
  data: CanvasNodeData
}

export type CanvasEdgeData = {
  role: CanvasEdgeRole
}

export type CanvasPersistedEdge = {
  id: string
  source: string
  target: string
  role: CanvasEdgeRole
}

export type CanvasDocumentV1 = {
  schemaVersion: typeof CANVAS_SCHEMA_VERSION
  id: string
  title: string
  /** Where this project and its media live ('cloud' synced vs browser-only 'local' IndexedDB). */
  storageLocation?: CanvasStorageLocation
  /** Server-assigned optimistic lock revision (`X-Canvas-Version`). */
  version?: number
  createdAt: string
  updatedAt: string
  backgroundMode: CanvasBackgroundMode
  stylePreset?: CanvasStylePreset
  viewport: CanvasViewport
  nodes: CanvasPersistedNode[]
  edges: CanvasPersistedEdge[]
  /** Runtime-only flag set on summary-list stubs (`?fields=summary`) before full doc load. */
  isSummaryStub?: boolean
  /** Runtime-only server node count metadata for unloaded summary stubs. */
  summaryNodeCount?: number
}

export type CanvasProjectCoverItem = {
  id: string
  kind: 'image' | 'video'
  url?: string
  thumbKey?: string
  blobId?: string
}

export type CanvasProjectMiniNode = {
  id: string
  kind: CanvasNodeKind
  x: number
  y: number
  w: number
  h: number
  hasMedia: boolean
}

export type CanvasProjectMiniEdge = {
  id: string
  x1: number
  y1: number
  x2: number
  y2: number
}

export type CanvasProjectCardSummary = {
  id: string
  title: string
  storageLocation?: CanvasStorageLocation
  storageBytes?: number
  uploadStorageBytes?: number
  artifactStorageBytes?: number
  createdAt: string
  updatedAt: string
  nodeCount: number
  imageCount: number
  videoCount: number
  audioCount: number
  textCount: number
  edgeCount: number
  coverUrl?: string
  coverThumbKey?: string
  coverBlobId?: string
  coverItems: CanvasProjectCoverItem[]
  previewSnippet?: string
  miniNodes: CanvasProjectMiniNode[]
  miniEdges: CanvasProjectMiniEdge[]
}

export type CanvasGraphSnapshot = {
  nodes: CanvasPersistedNode[]
  edges: CanvasPersistedEdge[]
}

export type CanvasFlowNode = Node<CanvasNodeData, CanvasNodeKind>

export type CanvasFlowEdge = Edge<CanvasEdgeData, 'storyboard'>

export type CanvasLibraryItem = {
  id: string
  taskId: string
  artifactKey: string
  kind: 'v' | 'i'
  url: string
  mimeType?: string
  modelName: string
  prompt: string
  ratioLabel: string
  size?: string
  duration?: number
  createdAt: number
}

export type CanvasReasoningEffort =
  | 'none'
  | 'minimal'
  | 'low'
  | 'medium'
  | 'high'
  | 'xhigh'
  | 'max'

export type CanvasChatModel = {
  id: string
  label: string
  icon?: string
  groups: string[]
  defaultGroup?: string
  groupRatios?: Record<string, number>
  contextLength?: number
  maxOutputTokens?: number
  reasoningSupport?: 'none' | 'custom'
  reasoningEfforts?: CanvasReasoningEffort[]
  defaultReasoningEffort?: CanvasReasoningEffort
}

export type CanvasAgentTokenUsage = {
  promptTokens: number
  completionTokens: number
  totalTokens: number
  cachedTokens?: number
  reasoningTokens?: number
}

export type CanvasAgentStreamMetrics = {
  /** Time from request start to first non-empty content/reasoning/tool delta (ms). */
  ttftMs?: number
  /** Total request duration from fetch start to stream end (ms). */
  durationMs: number
  /** Decode duration from first non-empty delta to stream end (ms). */
  decodeMs: number
  /** Output throughput in tokens/sec (exact when usage present, estimated otherwise). */
  tokensPerSec?: number
  /** Number of LLM rounds aggregated into this metrics entry (defaults to 1). */
  roundCount?: number
  /** True when token count or throughput was estimated from characters. */
  estimated?: boolean
}

export type CanvasAgentModelRef = {
  groupId: string
  modelId: string
  modelName: string
}

export type CanvasAgentPrefs = {
  defaultImageModel?: CanvasAgentModelRef
  defaultVideoModel?: CanvasAgentModelRef
  /** Per-model user context window budget/override in tokens. */
  contextLimitOverrides?: Record<string, number>
  /** Per-model user max output tokens (`max_tokens`) override. */
  maxOutputTokensOverrides?: Record<string, number>
  /** Whether to show collapsible reasoning blocks when upstream streams them. */
  showReasoning?: boolean
  /** Last explicitly chosen reasoning effort per chat model id ('' = model default). */
  reasoningEffortByModel?: Record<string, CanvasReasoningEffort | ''>
}

export type CanvasBillingEstimate = {
  available: boolean
  reason?: string
  unitUsd: number
  totalUsd: number
  totalQuota: number
  perRequestQuota: number
  group: string
  groupRatio: number
  userQuota: number
  sufficient: boolean
  billingSource: string
  matchedTier?: string
  count: number
  effectiveSeconds: number
}

export type CanvasStorageStats = {
  usedBytes: number
  quotaBytes: number
  assetCount: number
  maxAssets: number
  projectCount: number
  maxProjects: number
  backend: string
  projectBytes?: Record<string, number>
  projectArtifactBytes?: Record<string, number>
  projectTotalBytes?: Record<string, number>
}

export type CanvasFavoriteAsset = {
  assetKey: string
  originalName: string
  mimeType: string
  sizeBytes: number
  createdAt: number
  updatedAt: number
  contentUrl: string
}

export type DeleteCanvasProjectOptions = {
  deleteAssets?: boolean
  includeFavorites?: boolean
  keepTaskIds?: string[]
  keepBlobIds?: string[]
}

export type DeleteCanvasProjectResult = {
  removedBlobs: number
  removedThumbs: number
  removedTasks: number
  freedBytes: number
}

export type CanvasDocumentMediaItem = {
  id: string
  source: 'task-artifact' | 'local-blob' | 'external-url'
  origin: 'generated' | 'upload'
  kind: 'video' | 'image' | 'audio'
  title: string
  taskId?: string
  artifactKey?: string
  blobId?: string
  url?: string
  thumbnailKey?: string
  mimeType?: string
  bytes?: number
  aspectRatio?: string
  duration?: number
}

export type CanvasAgentToolLog = {
  id: string
  name: string
  summary: string
  /** Optional i18n key + params for localized rendering in ToolLogPill. */
  summaryKey?: string
  summaryParams?: Record<string, string | number>
  status: 'done' | 'error' | 'cancelled'
}

export type CanvasAgentPendingAction =
  | {
      id: string
      kind: 'trigger_generation'
      nodeIds: string[]
      items: Array<{
        nodeId: string
        title: string
        mediaKind: 'image' | 'video'
        modelName: string
        estimatedCost?: number
      }>
      totalEstimatedCost?: number
      estimateUnavailable: boolean
      status: 'pending' | 'approved' | 'rejected'
    }
  | {
      id: string
      kind: 'delete_cards'
      nodeIds: string[]
      titles: string[]
      status: 'pending' | 'approved' | 'rejected'
    }

export type CanvasAgentMessage = {
  id: string
  role: 'user' | 'assistant'
  content: string
  reasoningContent?: string
  reasoningDurationMs?: number
  reasoningEffort?: CanvasReasoningEffort
  createdAt: string
  modelId?: string
  group?: string
  /** Cumulative token usage across all tool-call rounds in this turn. */
  usage?: CanvasAgentTokenUsage
  /** Final round token usage snapshot representing active context occupancy. */
  contextUsage?: CanvasAgentTokenUsage
  /** Final round latency and output throughput metrics (averaged across multi-round turns). */
  metrics?: CanvasAgentStreamMetrics
  /** Authoritative settled quota points fetched from `/api/log/self` by request ID. */
  costQuota?: number
  /** Instant estimated cost in USD from `/api/pricing` when `costQuota` is unavailable. */
  estimatedCostUsd?: number
  mentionedNodeIds?: string[]
  toolLogs?: CanvasAgentToolLog[]
  pendingAction?: CanvasAgentPendingAction
  error?: string
}

export type CanvasAgentContextCompaction = {
  /** Structured summary replacing all thread messages up to and including `throughMessageId`. */
  summary: string
  /** ID of the last historical message folded into `summary`. */
  throughMessageId: string
  /** Number of UI thread messages folded into `summary`. */
  compactedCount: number
  /** ISO timestamp when compaction last ran. */
  updatedAt: string
  /** Estimated token count of `summary`. */
  summaryTokens?: number
}

export type CanvasAgentThread = {
  id: string
  projectId: string
  title: string
  modelId: string
  group?: string
  reasoningEffort?: CanvasReasoningEffort
  compaction?: CanvasAgentContextCompaction
  version?: number
  createdAt: string
  updatedAt: string
  messages: CanvasAgentMessage[]
}

export type CanvasPendingLaunch =
  | {
      projectId: string
      kind: 'agent'
      prompt: string
      modelId?: string
      skillId?: string
    }
  | {
      projectId: string
      kind: 'generate-node'
      nodeId: string
    }
