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

/**
 * The twelve vendor magnets on the fridge door. These are design definitions
 * (colours, icon, how to recognise the vendor in /api/pricing), not data:
 * model counts, groups and prices come from the pricing API.
 */
export type MagnetProvider = {
  id: string
  name: string
  /** i18n key: the vendor family shown under the big name */
  familyKey: string
  /** LobeHub icon name for the flat (non-WebGL / mobile) sticker */
  icon: string
  bg: string
  fg: string
  acc: string
  /** lower-case fragments matched against the pricing vendor name / icon */
  vendorAliases: string[]
  /** fallback when a model has no vendor: model name pattern */
  modelPattern: RegExp
  /** models shown first on the note when the site lists them */
  preferred: string[]
}

export const DEFAULT_PALETTE = { bg: '#FF4F1F', fg: '#0A0A0A', acc: '#F2EFE6' }

export const MAGNET_PROVIDERS: MagnetProvider[] = [
  {
    id: 'anthropic',
    name: 'Anthropic',
    familyKey: 'Claude family',
    icon: 'Claude.Color',
    bg: '#C8643B',
    fg: '#FFF4E8',
    acc: '#0A0A0A',
    vendorAliases: ['anthropic', 'claude'],
    modelPattern: /^claude/i,
    preferred: ['claude-sonnet-4-5', 'claude-opus-4-1', 'claude-haiku-4-5'],
  },
  {
    id: 'openai',
    name: 'OpenAI',
    familyKey: 'GPT family',
    icon: 'OpenAI',
    bg: '#F2EFE6',
    fg: '#0A0A0A',
    acc: '#FF4F1F',
    vendorAliases: ['openai'],
    modelPattern: /^(gpt|o\d|chatgpt|dall-e|text-embedding|whisper|tts|codex)/i,
    preferred: ['gpt-5.1', 'gpt-5', 'gpt-5.1-codex', 'o4-mini', 'gpt-4o'],
  },
  {
    id: 'google',
    name: 'Google',
    familyKey: 'Gemini family',
    icon: 'Gemini.Color',
    bg: '#2F6BD9',
    fg: '#F3F6FF',
    acc: '#FFD23F',
    vendorAliases: ['google', 'gemini', 'vertex'],
    modelPattern: /^(gemini|veo|imagen|gemma)/i,
    preferred: ['gemini-3-pro', 'gemini-2.5-pro', 'gemini-2.5-flash'],
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    familyKey: 'DeepSeek family',
    icon: 'DeepSeek.Color',
    bg: '#2A9D8F',
    fg: '#F0FFFB',
    acc: '#FFD23F',
    vendorAliases: ['deepseek'],
    modelPattern: /^deepseek/i,
    preferred: ['deepseek-v3.2', 'deepseek-chat', 'deepseek-r1', 'deepseek-reasoner'],
  },
  {
    id: 'bytedance',
    name: 'ByteDance',
    familyKey: 'ByteDance · Doubao',
    icon: 'Doubao.Color',
    bg: '#8C5BD6',
    fg: '#FBF6FF',
    acc: '#FFD23F',
    vendorAliases: ['bytedance', 'doubao', 'volc', '字节', '豆包', '火山'],
    modelPattern: /^(doubao|seedream|seedance|seed-)/i,
    preferred: ['doubao-seed-1.6', 'doubao-seed-1-6'],
  },
  {
    id: 'moonshot',
    name: 'Moonshot',
    familyKey: 'Kimi family',
    icon: 'Kimi.Color',
    bg: '#D9A21B',
    fg: '#1A1408',
    acc: '#F2EFE6',
    vendorAliases: ['moonshot', 'kimi', '月之暗面'],
    modelPattern: /^(kimi|moonshot)/i,
    preferred: ['kimi-k2'],
  },
  {
    id: 'qwen',
    name: 'Qwen',
    familyKey: 'Tongyi Qwen',
    icon: 'Qwen.Color',
    bg: '#D6457A',
    fg: '#FFF2F7',
    acc: '#FFD23F',
    vendorAliases: ['qwen', 'alibaba', 'aliyun', 'dashscope', '阿里', '通义'],
    modelPattern: /^(qwen|qwq|qvq)/i,
    preferred: ['qwen3-max', 'qwen3-coder-plus'],
  },
  {
    id: 'zhipu',
    name: 'Zhipu',
    familyKey: 'Zhipu GLM',
    icon: 'Zhipu.Color',
    bg: '#3B6E8F',
    fg: '#EEF6FB',
    acc: '#FFD23F',
    vendorAliases: ['zhipu', 'chatglm', '智谱'],
    modelPattern: /^(glm|cogview|cogvideo|chatglm)/i,
    preferred: ['glm-4.6', 'glm-4.5'],
  },
  {
    id: 'minimax',
    name: 'MiniMax',
    familyKey: 'MiniMax family',
    icon: 'Minimax.Color',
    bg: '#E0476B',
    fg: '#FFF3F6',
    acc: '#FFD23F',
    vendorAliases: ['minimax', '稀宇', 'hailuo'],
    modelPattern: /^(minimax|abab|hailuo|speech-0)/i,
    preferred: ['MiniMax-M2'],
  },
  {
    id: 'xai',
    name: 'xAI',
    familyKey: 'Grok family',
    icon: 'XAI',
    bg: '#2B2A28',
    fg: '#F2EFE6',
    acc: '#FF4F1F',
    vendorAliases: ['xai', 'grok'],
    modelPattern: /^grok/i,
    preferred: ['grok-4', 'grok-4-fast', 'grok-code-fast-1'],
  },
  {
    id: 'mistral',
    name: 'Mistral',
    familyKey: 'Mistral family',
    icon: 'Mistral.Color',
    bg: '#F07A1A',
    fg: '#1A0E04',
    acc: '#F2EFE6',
    vendorAliases: ['mistral'],
    modelPattern: /^(mistral|codestral|magistral|pixtral|ministral|devstral)/i,
    preferred: ['mistral-large-latest', 'codestral-latest'],
  },
  {
    id: 'meta',
    name: 'Meta',
    familyKey: 'Llama family',
    icon: 'Meta.Color',
    bg: '#3F66E0',
    fg: '#F3F6FF',
    acc: '#FFD23F',
    vendorAliases: ['meta', 'llama'],
    modelPattern: /^llama/i,
    preferred: ['llama-4-maverick', 'llama-4-scout'],
  },
]
