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
import type { PricingModel } from '../types'
import { hasTaskUsageSchema } from './dynamic-price'
import { withBasePricing } from './plugin-pricing'

/** Top-level Model Plaza partition: LLM chat/reasoning vs Media/Task/Other models */
export type ModelCategory = 'llm' | 'media' | 'all'

/** Sub-categories inside the non-LLM Media & Task tab */
export type MediaSubkind =
  | 'all'
  | 'image'
  | 'video'
  | 'audio'
  | 'task'
  | 'embedding'

const CHAT_ENDPOINTS = new Set([
  'openai',
  'openai-response',
  'anthropic',
  'gemini',
])

const VIDEO_NAME_RE =
  /(^|[-_/.\s])(sora|kling|veo|runway|luma|pika|vidu|hailuo|happywan|magi[-_]?[0-9]|minimax[-_]?video|minimax[-_]?h[0-9]|wanx?[-_]?2|wan[-_]?2|wan[-_]?3|seedance|cogvideo|jimeng[-_]?video|pixverse|hunyuan[-_]?video|dream[-_]?machine|video[-_]?gen)|视频/i

const IMAGE_NAME_RE =
  /(^|[-_/.\s])(gpt[-_]?image|dall[-_]?e|dalle|midjourney|mj[-_]|flux|imagen|ideogram|recraft|sdxl|stable[-_]?diffusion|seedream|kolors|cogview|krea|z[-_]?image|grok[-_]?imagine[-_]?image|wanx?[-_]?image|jimeng[-_]?image|qwen[-_]?image|nano[-_]?banana|grok[-_]?2[-_]?image|gemini.*image|imagen[-_]?[0-9]|photo[-_]?maker|kontext)|[-_](image|img)(?:[-_.\s0-9]|$)|(生图|画图|绘图|文生图|图生图|绘画)/i

const AUDIO_NAME_RE =
  /(^|[-_/.\s])(tts|whisper|transcribe|suno|udio|eleven|cosyvoice|fish[-_]?speech|sensevoice|fun[-_]?asr|paraformer|seed[-_]?tts|minimax[-_]?speech|minimax[-_]?music|speech[-_]?[0-9]|music[-_]?[0-9]|chirp|lyria)|[-_]tts(?:[-_.\s0-9]|$)|(音频|语音|音乐|配音)/i

const EMBEDDING_RERANK_RE =
  /(^|[-_/.\s])(text[-_]?embedding|embedding|embed[-_]|bge[-_]|rerank|jina[-_]?rerank|moderation|omni[-_]?moderation)|(向量|重排)/i

const VIDEO_TAG_RE = /(video|视频|文生视频|图生视频)/i
const IMAGE_TAG_RE =
  /(image|图像|绘画|生图|画图|绘图|文生图|图生图|draw|paint)/i
const AUDIO_TAG_RE =
  /(audio|tts|stt|asr|speech|voice|music|音频|语音|音乐|配音)/i
const EMBEDDING_TAG_RE = /(embedding|rerank|向量|重排|moderation|审核)/i
const CHAT_TAG_RE = /(chat|reasoning|coding|code|llm|对话|推理|编程|代码)/i

const VIDEO_DESC_RE =
  /(文生视频|图生视频|视频生成|视频时长|video\s+generation)/i
const IMAGE_DESC_RE =
  /(部署生图|文生图|图生图|张图\/次|出图张数|image\s+generation)/i
const AUDIO_DESC_RE =
  /(纯文本合成|一条音频|预置音色|语音合成|音乐生成|text[- ]to[- ]speech)/i

const VIDEO_EXPR_RE =
  /\bu\s*\(\s*["'](?:seconds|duration_seconds|reference_video_seconds)["']\s*\)/
const IMAGE_EXPR_RE = /\bu\s*\(\s*["'](?:images|image_count)["']\s*\)/

function isTaskPluginModel(listedModel: PricingModel): boolean {
  const base = withBasePricing(listedModel)
  return (
    hasTaskUsageSchema(base) ||
    Boolean(
      listedModel.billing_plugin_variants &&
      listedModel.billing_plugin_variants.length > 0
    )
  )
}

function detectMediaSubkindFromSignals(
  model: PricingModel,
  isTask: boolean
): Exclude<MediaSubkind, 'all'> | null {
  const name = model.model_name || ''
  const tags = model.tags || ''
  const desc = model.description || ''
  const expr = model.billing_expr || ''
  const groups = model.enable_groups || []
  const endpoints = (model.supported_endpoint_types || []).map((e) =>
    e.toLowerCase()
  )
  const outMods = model.output_modalities || []
  const caps = model.capabilities || []
  const schemaKeys = Object.keys(model.billing_usage_schema || {})
  const allGroupsMatch = (re: RegExp) =>
    groups.length > 0 && groups.every((g) => re.test(g))

  // 1. Explicit image signals checked before broad video family prefixes so
  // hybrid names like "minimax-h3-image" classify as image rather than video.
  if (
    IMAGE_NAME_RE.test(name) ||
    endpoints.some((e) => /(image|midjourney|mj|dall|flux)/i.test(e)) ||
    (outMods.includes('image') && !outMods.includes('text')) ||
    (IMAGE_TAG_RE.test(tags) && !CHAT_TAG_RE.test(tags)) ||
    allGroupsMatch(IMAGE_TAG_RE)
  ) {
    return 'image'
  }

  // 2. Explicit video signals
  if (
    VIDEO_NAME_RE.test(name) ||
    endpoints.some((e) =>
      /(video|kling|sora|veo|luma|vidu|runway|seedance|hailuo)/i.test(e)
    ) ||
    (outMods.includes('video') && !outMods.includes('text')) ||
    VIDEO_TAG_RE.test(tags) ||
    allGroupsMatch(VIDEO_TAG_RE) ||
    schemaKeys.some(
      (k) =>
        k === 'seconds' ||
        k === 'duration_seconds' ||
        k === 'reference_video_seconds'
    ) ||
    VIDEO_EXPR_RE.test(expr)
  ) {
    return 'video'
  }

  // 3. Explicit audio / speech / music signals
  if (
    AUDIO_NAME_RE.test(name) ||
    endpoints.some((e) => /(audio|tts|speech|suno|music|transcri)/i.test(e)) ||
    (outMods.includes('audio') && !outMods.includes('text')) ||
    (AUDIO_TAG_RE.test(tags) && !CHAT_TAG_RE.test(tags)) ||
    allGroupsMatch(AUDIO_TAG_RE)
  ) {
    return 'audio'
  }

  // 4. Embedding / Rerank / Moderation utility models
  if (
    EMBEDDING_RERANK_RE.test(name) ||
    endpoints.some((e) => /(rerank|embed)/i.test(e)) ||
    (caps.length > 0 && caps.every((c) => c === 'embeddings')) ||
    (EMBEDDING_TAG_RE.test(tags) && !CHAT_TAG_RE.test(tags))
  ) {
    return 'embedding'
  }

  // 5. Usage-schema / description hints when tags & endpoints are generic
  if (
    schemaKeys.some((k) => k === 'images' || k === 'image_count') ||
    IMAGE_EXPR_RE.test(expr) ||
    (!CHAT_TAG_RE.test(tags) && IMAGE_DESC_RE.test(desc))
  ) {
    return 'image'
  }
  if (!CHAT_TAG_RE.test(tags) && VIDEO_DESC_RE.test(desc)) {
    return 'video'
  }
  if (!CHAT_TAG_RE.test(tags) && AUDIO_DESC_RE.test(desc)) {
    return 'audio'
  }

  // 6. Generic task-plugin billed models
  if (isTask) {
    return 'task'
  }

  // 7. Non-chat endpoints only (no standard LLM chat endpoints)
  if (endpoints.length > 0 && endpoints.every((e) => !CHAT_ENDPOINTS.has(e))) {
    return 'task'
  }

  return null
}

/**
 * Classify a pricing model into either:
 * - 'llm': Text / Chat / Reasoning / Code / Multimodal chat language models
 * - 'media': Image, Video, Audio, Music, Embedding/Rerank, or Task-plugin models
 */
export function classifyModelCategory(
  listedModel: PricingModel
): 'llm' | 'media' {
  const isTask = isTaskPluginModel(listedModel)
  const subkind = detectMediaSubkindFromSignals(listedModel, isTask)
  return subkind ? 'media' : 'llm'
}

/**
 * Get the fine-grained media subkind for a non-LLM model (or 'task' fallback).
 */
export function getMediaModelSubkind(
  listedModel: PricingModel
): Exclude<MediaSubkind, 'all'> {
  const isTask = isTaskPluginModel(listedModel)
  return detectMediaSubkindFromSignals(listedModel, isTask) ?? 'task'
}

/** Whether a model uses a task plugin or dynamic task billing schema. */
export function requiresTaskPluginBadge(listedModel: PricingModel): boolean {
  return isTaskPluginModel(listedModel)
}

/** Filter models by primary category ('llm' | 'media' | 'all') and optional media subkind. */
export function filterByModelCategory(
  models: PricingModel[],
  category: ModelCategory,
  mediaSubkind: MediaSubkind = 'all'
): PricingModel[] {
  if (category === 'all') return models
  const scoped = models.filter((m) => classifyModelCategory(m) === category)
  if (category !== 'media' || mediaSubkind === 'all') return scoped
  if (mediaSubkind === 'task') {
    return scoped.filter(
      (m) => isTaskPluginModel(m) || getMediaModelSubkind(m) === 'task'
    )
  }
  return scoped.filter((m) => getMediaModelSubkind(m) === mediaSubkind)
}
