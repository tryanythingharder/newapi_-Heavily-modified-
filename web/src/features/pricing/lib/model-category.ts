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
  /(^|[-_/.\s])(sora|kling|veo|runway|luma|pika|vidu|hailuo|minimax[-_]?video|wanx?[-_]?2|wan[-_]?2|seedance|cogvideo|jimeng[-_]?video|pixverse|hunyuan[-_]?video|dream[-_]?machine|video[-_]?gen)/i

const IMAGE_NAME_RE =
  /(^|[-_/.\s])(gpt[-_]?image|dall[-_]?e|dalle|midjourney|mj[-_]|flux|imagen|ideogram|recraft|sdxl|stable[-_]?diffusion|seedream|kolors|cogview|wanx?[-_]?image|jimeng[-_]?image|qwen[-_]?image|nano[-_]?banana|grok[-_]?2[-_]?image|gemini.*image|imagen[-_]?[0-9]|photo[-_]?maker|kontext)/i

const AUDIO_NAME_RE =
  /(^|[-_/.\s])(tts|whisper|transcribe|suno|udio|eleven|cosyvoice|fish[-_]?speech|sensevoice|fun[-_]?asr|paraformer|minimax[-_]?speech|minimax[-_]?music|speech[-_]?[0-9]|music[-_]?[0-9]|chirp|lyria)/i

const EMBEDDING_RERANK_RE =
  /(^|[-_/.\s])(text[-_]?embedding|embedding|embed[-_]|bge[-_]|rerank|jina[-_]?rerank|moderation|omni[-_]?moderation)/i

const VIDEO_TAG_RE = /(video|视频|文生视频|图生视频)/i
const IMAGE_TAG_RE = /(image|图像|绘画|生图|文生图|图生图|draw|paint)/i
const AUDIO_TAG_RE = /(audio|tts|stt|asr|speech|voice|music|音频|语音|音乐)/i
const EMBEDDING_TAG_RE = /(embedding|rerank|向量|重排|moderation|审核)/i
const CHAT_TAG_RE = /(chat|reasoning|coding|code|llm|对话|推理|编程|代码)/i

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
  const endpoints = (model.supported_endpoint_types || []).map((e) =>
    e.toLowerCase()
  )
  const outMods = model.output_modalities || []
  const caps = model.capabilities || []

  // 1. Explicit video signals
  if (
    VIDEO_NAME_RE.test(name) ||
    endpoints.some((e) =>
      /(video|kling|sora|veo|luma|vidu|runway|seedance|hailuo)/i.test(e)
    ) ||
    (outMods.includes('video') && !outMods.includes('text')) ||
    VIDEO_TAG_RE.test(tags)
  ) {
    return 'video'
  }

  // 2. Explicit image generation signals
  if (
    IMAGE_NAME_RE.test(name) ||
    endpoints.some((e) => /(image|midjourney|mj|dall|flux)/i.test(e)) ||
    (outMods.includes('image') && !outMods.includes('text')) ||
    (IMAGE_TAG_RE.test(tags) && !CHAT_TAG_RE.test(tags))
  ) {
    return 'image'
  }

  // 3. Explicit audio / speech / music signals
  if (
    AUDIO_NAME_RE.test(name) ||
    endpoints.some((e) => /(audio|tts|speech|suno|music|transcri)/i.test(e)) ||
    (outMods.includes('audio') && !outMods.includes('text')) ||
    (AUDIO_TAG_RE.test(tags) && !CHAT_TAG_RE.test(tags))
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

  // 5. Generic task-plugin billed models
  if (isTask) {
    return 'task'
  }

  // 6. Non-chat endpoints only (no standard LLM chat endpoints)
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
