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
import { useQuery } from '@tanstack/react-query'
import { Check, ChevronRight, Copy, Layers, Search, Sparkles } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import { PublicLayout } from '@/components/layout'
import { getPricing } from '@/features/pricing/api'
import type { PricingModel } from '@/features/pricing/types'
import { cn } from '@/lib/utils'

type ModelDocParam = {
  name: string
  label?: string
  type: string
  required: string
  usage: string
}

type ModelDoc = {
  id: string
  title?: string
  overview?: Array<{ k: string; v: string }>
  caps?: string[]
  params?: ModelDocParam[]
  examples?: string[]
  inherited?: boolean
  inherited_from?: string
}

type Kind = 'chat' | 'image' | 'video' | 'audio' | 'embedding'

const KIND_LABEL: Record<Kind, string> = {
  chat: '对话',
  image: '图片',
  video: '视频',
  audio: '音频',
  embedding: '向量',
}

const KIND_ORDER: Kind[] = ['chat', 'image', 'video', 'audio', 'embedding']

const VIDEO_HINTS = [
  'seedance',
  'minimax',
  'minimax-h',
  'wan3',
  'wan-3',
  'sora',
  'veo',
  'kling',
  'hailuo',
  'video',
]
const IMAGE_HINTS = ['image', 'banana', 'seedream', 'mj-', 'midjourney', 'dall']

function modelKind(model: PricingModel): Kind {
  const name = model.model_name.toLowerCase()
  const endpoints = model.supported_endpoint_types || []
  // 名字里同时带厂商和 image 时（如 minimax-h3-image）应判为图片
  if (name.includes('image') && !name.includes('video')) return 'image'
  if (VIDEO_HINTS.some((hint) => name.includes(hint))) return 'video'
  if (
    endpoints.includes('image-generation') ||
    IMAGE_HINTS.some((hint) => name.includes(hint))
  ) {
    return 'image'
  }
  if (name.includes('embed')) return 'embedding'
  if (name.includes('tts') || name.includes('audio')) return 'audio'
  return 'chat'
}


const VENDOR_RULES: Array<[string, string[]]> = [
  ['OpenAI', ['gpt', 'o1', 'o3', 'o4', 'dall']],
  ['Anthropic', ['claude']],
  ['Google', ['gemini', 'gemma', 'nano-banana', 'banana']],
  ['DeepSeek', ['deepseek']],
  ['智谱', ['glm']],
  ['通义千问', ['qwen']],
  ['月之暗面', ['kimi', 'moonshot']],
  ['字节跳动', ['seedream', 'seedance', 'doubao']],
  ['快手', ['kling']],
  ['MiniMax', ['minimax', 'hailuo']],
  ['阿里', ['wan-', 'wan3', 'qwen-image']],
  ['Midjourney', ['mj-', 'midjourney']],
  ['xAI', ['grok']],
  ['OpenAI 视频', ['sora']],
]

function vendorFor(model: PricingModel): string {
  const name = model.model_name.toLowerCase()
  for (const [vendor, keys] of VENDOR_RULES) {
    if (keys.some((key) => name.includes(key))) return vendor
  }
  return '其他'
}

// 展示前清洗上游线索（线路编号、官转/官渠等）
function cleanText(text?: string): string {
  if (!text) return ''
  return text
    .replace(/线路[一二三四五六七八九十\d]+/g, '')
    .replace(/官转|官渠|透传链接/g, '')
    .replace(/^[\s|:：-]+|[\s|:：-]+$/g, '')
    .replace(/\s*\|\s*/g, ' · ')
    .replace(/\s{2,}/g, ' ')
}

function priceLabel(model: PricingModel) {
  if (model.quota_type === 1 && model.model_price) {
    return `$${model.model_price} / 次`
  }
  const billing = (model.description || '').match(/按(秒|条|次|张)计费?/)
  if (billing) return `按${billing[1]}计费`
  const mode = (model as unknown as { billing_mode?: string }).billing_mode
  if (mode === 'tiered_expr') return '阶梯计费'
  return '按 Token 计费'
}


type Capability = {
  duration?: string
  resolutions?: string[]
  ratios?: string[]
  refImages?: string
  billing?: string
}

// 从模型自身的配置文案里解析出参数，避免文档写死与上游能力不符
function parseCapability(text?: string): Capability {
  const src = text || ''
  const cap: Capability = {}

  const duration =
    src.match(/(\d+)\s*[-–~]\s*(\d+)\s*秒/) ||
    src.match(/(\d+)\s*秒/)
  if (duration) {
    cap.duration = duration[2]
      ? `${duration[1]}–${duration[2]} 秒`
      : `${duration[1]} 秒`
  }

  const resolutions = src.match(/\b\d{3,4}[pP]\b/g)
  if (resolutions) {
    cap.resolutions = [...new Set(resolutions.map((r) => r.toLowerCase()))]
  }

  const ratios = src.match(/\b\d{1,2}:\d{1,2}\b/g)
  if (ratios) {
    cap.ratios = [...new Set(ratios)]
  }

  const refRange = src.match(/(\d+)\s*[-–~]\s*(\d+)\s*[张图]/)
  const refSingle = src.match(/(\d+)\s*[张图]/)
  if (refRange) cap.refImages = `${refRange[1]}–${refRange[2]} 张`
  else if (refSingle) cap.refImages = `最多 ${refSingle[1]} 张`

  const billing = src.match(/按(秒|条|次|张|token)/)
  if (billing) cap.billing = `按${billing[1]}计费`

  return cap
}


function fallbackParams(kind: Kind, cap: Capability, isMj: boolean): ModelDocParam[] {
  const rows: ModelDocParam[] = [
    { name: 'model', type: 'string', required: '必填', usage: '当前模型的 API ID' },
    { name: 'prompt', type: 'string', required: '必填', usage: '提示词' },
  ]
  if (kind === 'video') {
    if (cap.duration)
      rows.push({ name: 'seconds', type: 'number', required: '可选', usage: `时长：${cap.duration}` })
    if (cap.resolutions)
      rows.push({ name: 'resolution', type: 'string', required: '可选', usage: `分辨率：${cap.resolutions.join(' / ')}` })
    if (cap.ratios)
      rows.push({ name: 'aspect_ratio', type: 'string', required: '可选', usage: `画面比例：${cap.ratios.join(' / ')}` })
    if (cap.refImages)
      rows.push({ name: 'image', type: 'array', required: '可选', usage: `参考图 URL：${cap.refImages}` })
  } else if (kind === 'image') {
    if (cap.resolutions)
      rows.push({ name: 'resolution', type: 'string', required: '可选', usage: `分辨率档位：${cap.resolutions.join(' / ')}` })
    if (cap.ratios)
      rows.push({ name: 'size', type: 'string', required: '可选', usage: `画幅：${cap.ratios.join(' / ')}` })
    if (cap.refImages)
      rows.push({ name: 'image', type: 'array', required: '可选', usage: `参考图：${cap.refImages}` })
    if (isMj)
      rows.push({ name: 'action', type: 'string', required: '可选', usage: '放大 / 变体 / 重绘等操作，需配合 task_id' })
  } else {
    rows.push(
      { name: 'messages', type: 'array', required: '必填', usage: 'OpenAI 消息数组' },
      { name: 'stream', type: 'boolean', required: '可选', usage: '默认 false' },
      { name: 'max_tokens', type: 'integer', required: '可选', usage: '输出上限' },
      { name: 'temperature', type: 'number', required: '可选', usage: '0 – 2' }
    )
  }
  return rows
}

function endpointForModel(model: PricingModel, kind: Kind) {
  const name = model.model_name.toLowerCase()
  if (name.startsWith('mj-') || name.startsWith('midjourney')) {
    return '/mj/submit/imagine'
  }
  return endpointFor(kind)
}

function endpointFor(kind: Kind) {
  if (kind === 'image') return '/v1/images/generations'
  if (kind === 'video') return '/v1/videos'
  if (kind === 'embedding') return '/v1/embeddings'
  return '/v1/chat/completions'
}

function tagsFor(model: PricingModel, kind: Kind) {
  const tags = [KIND_LABEL[kind]]
  const name = model.model_name.toLowerCase()
  if (name.includes('gpt')) tags.push('openai')
  else if (name.includes('claude')) tags.push('anthropic')
  else if (name.includes('gemini')) tags.push('google')
  else if (name.includes('deepseek')) tags.push('deepseek')
  else if (name.includes('glm')) tags.push('zhipu')
  else if (name.includes('qwen')) tags.push('qwen')
  else if (name.includes('kimi')) tags.push('moonshot')
  else if (name.includes('banana') || name.includes('seedream')) tags.push('image')
  else if (name.includes('wan')) tags.push('wan')
  return tags.slice(0, 3)
}

function CodeBlock({
  code,
  lang,
  path,
}: {
  code: string
  lang?: string
  path?: string
}) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      /* ignore */
    }
  }
  return (
    <div className='my-4 overflow-hidden rounded-none border-2 border-[#141312] bg-[#141312]'>
      <div className='flex items-center justify-between border-b border-white/10 px-4 py-2'>
        <span className='font-mono text-[10.5px] tracking-[0.16em] text-[#F4F2EC]/55 uppercase'>
          {path || lang || 'shell'}
        </span>
        <button
          type='button'
          onClick={copy}
          className='inline-flex items-center gap-1 border border-[#F4F2EC]/25 px-2 py-1 font-mono text-[10.5px] tracking-wider text-[#F4F2EC]/80 uppercase transition-colors hover:border-[#E0281A] hover:text-[#E0281A]'
        >
          {copied ? <Check className='size-3' /> : <Copy className='size-3' />}
          {copied ? '已复制' : '复制'}
        </button>
      </div>
      <pre className='overflow-x-auto p-4 font-mono text-[12.5px] leading-relaxed text-zinc-200'>
        <code>{code}</code>
      </pre>
    </div>
  )
}

function Section({
  id,
  title,
  kicker,
  children,
}: {
  id: string
  title: string
  kicker?: string
  children: React.ReactNode
}) {
  return (
    <section id={id} className='scroll-mt-24 border-t-2 border-[#141312]/12 pt-10'>
      {kicker && (
        <div className='mb-2 flex items-center gap-2 font-mono text-[10.5px] tracking-[0.2em] text-[#6E6E66] uppercase'>
          <span className='inline-block h-px w-6 bg-[#E0281A]' />
          {kicker}
        </div>
      )}
      <h2 className='mb-4 text-[26px] leading-tight font-extrabold tracking-tight'>
        {title}
      </h2>
      {children}
    </section>
  )
}

function ParamTable({ rows }: { rows: string[][] }) {
  return (
    <div className='my-3 overflow-x-auto border border-[#141312]/20'>
      <table className='w-full text-sm'>
        <thead className='bg-[#141312]/[0.04]'>
          <tr className='text-left'>
            <th className='px-3 py-2 font-mono text-[10.5px] font-semibold tracking-[0.16em] uppercase'>参数</th>
            <th className='px-3 py-2 font-mono text-[10.5px] font-semibold tracking-[0.16em] uppercase'>取值</th>
            <th className='px-3 py-2 font-mono text-[10.5px] font-semibold tracking-[0.16em] uppercase'>说明</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, value, desc]) => (
            <tr key={name} className='border-t border-[#141312]/12'>
              <td className='px-3 py-2 font-mono text-xs'>{name}</td>
              <td className='text-muted-foreground px-3 py-2 text-xs'>
                {value}
              </td>
              <td className='px-3 py-2'>{desc}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const NAV = [
  { id: 'quickstart', label: '快速开始' },
  { id: 'auth', label: '认证与令牌' },
  { id: 'endpoints', label: '端点一览' },
  { id: 'images', label: '图片生成' },
  { id: 'async-image', label: '异步生图' },
  { id: 'video', label: '视频生成' },
  { id: 'gpt', label: 'GPT 系列' },
  { id: 'models', label: '模型目录' },
  { id: 'errors', label: '错误码' },
  { id: 'faq', label: '常见问题' },
]

const CHAT_PARAMS = [
  ['model', '见模型目录', '必填'],
  ['messages', 'OpenAI 消息数组', '必填'],
  ['stream', 'true / false', '流式返回'],
  ['max_tokens', '整数', '输出上限'],
  ['temperature', '0 – 2', '随机度'],
  ['reasoning_effort', 'none / low / medium / high / max', '仅 GPT 系列支持'],
]

const IMAGE_PARAMS = [
  ['model', '见模型目录', '必填'],
  ['prompt', '文本', '必填，提示词'],
  ['n', '1 – 4', '生成张数，默认 1'],
  ['size', '1K / 2K / 4K 或 1024x1024 等', '各模型支持的档位不同，见模型详情'],
  ['quality', 'standard / high / auto', '画质档位'],
  ['response_format', 'url / b64_json', '默认 url'],
  ['async', 'true / false', '异步任务，见「异步生图」'],
]

const VIDEO_PARAMS = [
  ['model', '见模型目录', '必填'],
  ['prompt', '文本', '必填'],
  ['seconds', '3 – 15', '时长'],
  ['resolution', '480p / 720p / 1080p', '分辨率'],
  ['aspect_ratio', '16:9 / 9:16 / 1:1', '画面比例'],
  ['image', 'URL 数组', '参考图'],
]


function ParamsTable({ params }: { params: ModelDocParam[] }) {
  return (
    <div className='max-h-96 overflow-auto border border-[#141312]/20'>
      <table className='w-full text-[12px]'>
        <thead className='sticky top-0 bg-[#F4F2EC] dark:bg-card'>
          <tr className='text-left'>
            <th className='px-2 py-1.5 font-mono text-[10px] tracking-wider uppercase'>字段</th>
            <th className='px-2 py-1.5 font-mono text-[10px] tracking-wider uppercase'>类型</th>
            <th className='px-2 py-1.5 font-mono text-[10px] tracking-wider uppercase'>必填</th>
            <th className='px-2 py-1.5 font-mono text-[10px] tracking-wider uppercase'>说明</th>
          </tr>
        </thead>
        <tbody>
          {params.map((param, index) => (
            <tr key={`${param.name}-${index}`} className='border-t border-[#141312]/10 align-top'>
              <td className='px-2 py-1.5 font-mono text-[11px] whitespace-nowrap'>
                {param.name}
                {param.label ? (
                  <span className='ml-1.5 text-[10px] text-[#5B5B54]'>{param.label}</span>
                ) : null}
              </td>
              <td className='px-2 py-1.5 font-mono text-[10.5px] text-[#5B5B54]'>{param.type}</td>
              <td className='px-2 py-1.5 text-[10.5px] whitespace-nowrap'>
                {param.required === '必填' ? (
                  <span className='text-[#E0281A]'>必填</span>
                ) : (
                  param.required
                )}
              </td>
              <td className='px-2 py-1.5 leading-relaxed'>{param.usage}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function ModelDetail({
  model,
  doc,
  onBack,
}: {
  model: PricingModel
  doc?: ModelDoc
  onBack: () => void
}) {
  const kind = modelKind(model)
  const endpoint = endpointForModel(model, kind)
  const isMj = endpoint.startsWith('/mj/')
  const cap = parseCapability(model.description)
  const spec = (key: string) =>
    doc?.overview?.find((item) => item.k.includes(key))?.v || ''
  const specSeconds = (() => {
    const v = spec('时长')
    const m = v.match(/(\d+)/)
    return m ? m[1] : ''
  })()
  const specResolution = (() => {
    const v = spec('分辨率')
    const m = v.match(/(\d{3,4}p)/i)
    return m ? m[1].toLowerCase() : ''
  })()
  const specRatio = (() => {
    const v = spec('画面比例')
    const d = v.match(/默认\s*(\d{1,2}:\d{1,2})/)
    if (d) return d[1]
    const m = v.match(/(\d{1,2}:\d{1,2})/)
    return m ? m[1] : ''
  })()
  const params =
    kind === 'image' ? IMAGE_PARAMS : kind === 'video' ? VIDEO_PARAMS : CHAT_PARAMS
  // 只展示最小可用示例：各模型的可选参数差异很大，写在「能力说明」里
  const example = isMj
    ? `curl https://relaycat.best/mj/submit/imagine \\\n  -H "Authorization: Bearer ***" \\\n  -H "Content-Type: application/json" \\\n  -d '{"model":"${model.model_name}","prompt":"一只坐在窗台上的橘猫 --ar 3:4"}'`
    : kind === 'image'
      ? `curl https://relaycat.best${endpoint} \\\n  -H "Authorization: Bearer ***" \\\n  -H "Content-Type: application/json" \\\n  -d '{"model":"${model.model_name}","prompt":"一只坐在窗台上的橘猫"}'`
      : kind === 'video'
        ? `curl https://relaycat.best${endpoint} \\\n  -H "Authorization: Bearer ***" \\\n  -H "Content-Type: application/json" \\\n  -d '{"model":"${model.model_name}","prompt":"海浪拍打礁石，电影质感"${specSeconds || cap.duration ? `,"seconds":${parseInt(specSeconds || cap.duration || '0')}` : ''}${specRatio || cap.ratios ? `,"aspect_ratio":"${specRatio || cap.ratios?.[0]}"` : ''}${specResolution || cap.resolutions ? `,"resolution":"${specResolution || cap.resolutions?.[cap.resolutions.length - 1]}"` : ''}}'`
        : `curl https://relaycat.best${endpoint} \\\n  -H "Authorization: Bearer ***" \\\n  -H "Content-Type: application/json" \\\n  -d '{"model":"${model.model_name}","messages":[{"role":"user","content":"你好"}]}'`

  return (
    <div className='border-2 border-[#141312] bg-[#F4F2EC] p-5 dark:bg-card'>
        <div className='mb-4 flex flex-wrap items-center gap-2 font-mono text-[10.5px] tracking-[0.16em] uppercase text-[#5B5B54]'>
          <button
            type='button'
            onClick={onBack}
            className='border border-[#141312]/30 px-2 py-1 hover:border-[#141312] hover:text-[#141312]'
          >
            ← 返回模型目录
          </button>
          <span>模型目录</span>
          <span>/</span>
          <span>{KIND_LABEL[kind]}</span>
          <span>/</span>
          <span className='text-[#141312]'>{model.model_name}</span>
        </div>
        {doc?.inherited && (
          <div className='mb-3 border-l-2 border-[#E0281A] pl-3 text-[11.5px] text-[#5B5B54]'>
            该版本与同系列模型共用参数，版本差异（分辨率 / 思考档位）已在参数表中标注。
          </div>
        )}
        <div className='flex items-start justify-between gap-4'>
          <div>
            <div className='font-mono text-base font-semibold'>
              {model.model_name}
            </div>
            <div className='mt-2 flex flex-wrap items-center gap-2 text-[11px]'>
              {tagsFor(model, kind).map((tag) => (
                <span key={tag} className='border border-[#141312]/20 px-1.5 py-0.5 font-mono text-[10px] tracking-wider uppercase'>
                  {tag}
                </span>
              ))}
              <span className='text-muted-foreground font-mono'>{endpoint}</span>
            </div>
          </div>
          <button
            type='button'
            onClick={onBack}
            className='border-2 border-[#141312] px-2 py-1 font-mono text-[10.5px] tracking-wider uppercase hover:bg-[#141312] hover:text-[#F4F2EC]'
          >
            返回
          </button>
        </div>

        <div className='mt-4 grid grid-cols-2 gap-3 text-sm'>
          <div className='border border-[#141312]/20 bg-white p-3 dark:bg-card'>
            <div className='text-muted-foreground text-[11px]'>计费</div>
            <div className='mt-1'>{priceLabel(model)}</div>
          </div>
          <div className='border border-[#141312]/20 bg-white p-3 dark:bg-card'>
            <div className='text-muted-foreground text-[11px]'>支持协议</div>
            <div className='mt-1 text-[12px]'>
              {(model.supported_endpoint_types || [])
                .filter((item) =>
                  ['openai', 'anthropic', 'gemini', 'openai-response'].includes(item)
                )
                .join(' / ') || 'openai'}
            </div>
          </div>
        </div>

        {cleanText(model.description) && (
          <>
            <h4 className='mt-5 mb-1 font-mono text-[10.5px] tracking-[0.18em] uppercase text-[#5B5B54]'>
              该模型能力
            </h4>
            <p className='border-l-2 border-[#E0281A] pl-3 text-[13px] leading-relaxed'>
              {cleanText(model.description)}
            </p>
          </>
        )}

        {doc?.overview && doc.overview.length > 0 && (
          <>
            <h4 className='mt-5 mb-1 font-mono text-[10.5px] tracking-[0.18em] uppercase text-[#5B5B54]'>
              模型规格
            </h4>
            <dl className='grid grid-cols-2 gap-x-4 gap-y-1.5 border border-[#141312]/15 p-3 text-[12.5px]'>
              {doc.overview.map((item, index) => (
                <div key={`${item.k}-${index}`} className='flex gap-2'>
                  <dt className='w-24 shrink-0 text-[#5B5B54]'>{item.k}</dt>
                  <dd className='min-w-0 flex-1'>{item.v}</dd>
                </div>
              ))}
            </dl>
          </>
        )}

        {doc?.caps && doc.caps.length > 0 && (
          <div className='mt-3 flex flex-wrap gap-1.5'>
            {doc.caps.map((cap, index) => (
              <code
                key={index}
                className='border border-[#141312]/20 px-1.5 py-0.5 font-mono text-[11px]'
              >
                {cap}
              </code>
            ))}
          </div>
        )}

        <h4 className='mt-5 mb-1 font-mono text-[10.5px] tracking-[0.18em] uppercase text-[#5B5B54]'>
          调用示例
        </h4>
        <CodeBlock
          code={doc?.examples?.[0] || example}
          lang='bash'
          path={`POST ${endpoint}`}
        />
        <p className='text-[11.5px] text-[#5B5B54]'>
          示例按该模型的实际能力填入默认值；未列出的参数请以「该模型能力」为准。
        </p>

        {!(doc?.params && doc.params.length > 0) &&
          (cap.duration || cap.resolutions || cap.ratios || cap.refImages) && (
          <>
            <h4 className='mt-5 mb-1 font-mono text-[10.5px] tracking-[0.18em] uppercase text-[#5B5B54]'>
              参数明细
            </h4>
            <ParamTable
              rows={[
                ...(cap.duration ? [['seconds', cap.duration, '时长']] : []),
                ...(cap.resolutions
                  ? [['resolution', cap.resolutions.join(' / '), '分辨率']]
                  : []),
                ...(cap.ratios ? [['aspect_ratio', cap.ratios.join(' / '), '画面比例']] : []),
                ...(cap.refImages ? [['image', cap.refImages, '参考图']] : []),
                ...(cap.billing ? [['计费', cap.billing, '按用量结算']] : []),
              ]}
            />
          </>
        )}

        <h4 className='mt-5 mb-1 font-mono text-[10.5px] tracking-[0.18em] uppercase text-[#5B5B54]'>
          请求参数（
          {(doc?.params && doc.params.length > 0
            ? doc.params
            : fallbackParams(kind, cap, isMj)
          ).length}
          ）
        </h4>
        <ParamsTable
          params={
            doc?.params && doc.params.length > 0
              ? doc.params
              : fallbackParams(kind, cap, isMj)
          }
        />
    </div>
  )
}

export function DocsPage() {
  const { data } = useQuery({
    queryKey: ['docs-pricing'],
    queryFn: getPricing,
    staleTime: 5 * 60 * 1000,
  })
  const models = data?.data ?? []

  const { data: modelDocs } = useQuery<Record<string, ModelDoc>>({
    queryKey: ['docs-model-docs'],
    queryFn: async () => {
      const res = await fetch('/model-docs.json')
      return res.ok ? res.json() : {}
    },
    staleTime: 30 * 60 * 1000,
  })

  const [kind, setKind] = useState<Kind | 'all'>('all')
  const [term, setTerm] = useState('')
  const [active, setActive] = useState<PricingModel | null>(null)
  const [activeSection, setActiveSection] = useState('quickstart')
  const [openKinds, setOpenKinds] = useState<Record<string, boolean>>({})
  const [openVendors, setOpenVendors] = useState<Record<string, boolean>>({})

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
        if (visible[0]) setActiveSection(visible[0].target.id)
      },
      { rootMargin: '-80px 0px -70% 0px', threshold: 0 }
    )
    for (const item of NAV) {
      const node = document.getElementById(item.id)
      if (node) observer.observe(node)
    }
    return () => observer.disconnect()
  }, [])

  const counts = useMemo(() => {
    const result: Record<string, number> = { all: models.length }
    for (const model of models) {
      const k = modelKind(model)
      result[k] = (result[k] || 0) + 1
    }
    return result
  }, [models])

  const rows = useMemo(() => {
    const query = term.trim().toLowerCase()
    return models
      .filter((model) => (kind === 'all' ? true : modelKind(model) === kind))
      .filter((model) => {
        if (!query) return true
        return (
          model.model_name.toLowerCase().includes(query) ||
          (model.description || '').toLowerCase().includes(query) ||
          (model.enable_groups || []).join(' ').toLowerCase().includes(query)
        )
      })
      .sort((a, b) => a.model_name.localeCompare(b.model_name))
  }, [models, kind, term])

  const tree = useMemo(() => {
    const result: Record<string, Array<[string, PricingModel[]]>> = {}
    for (const k of KIND_ORDER) {
      const list = models.filter((model) => modelKind(model) === k)
      if (!list.length) continue
      const grouped = new Map<string, PricingModel[]>()
      for (const model of list.sort((a, b) =>
        a.model_name.localeCompare(b.model_name)
      )) {
        const vendor = vendorFor(model)
        if (!grouped.has(vendor)) grouped.set(vendor, [])
        grouped.get(vendor)!.push(model)
      }
      result[k] = [...grouped.entries()].sort((a, b) => b[1].length - a[1].length)
    }
    return result
  }, [models])

  const modalities = KIND_ORDER.filter((k) => (counts[k] || 0) > 0).length

  return (
    <PublicLayout>
      <div className='min-h-screen bg-[#F4F2EC] text-[#141312] dark:bg-background dark:text-foreground'>
        <div className='mx-auto max-w-[1440px] px-4 pt-6 sm:px-6 lg:px-8'>
          <div className='mb-6 flex flex-wrap items-center justify-between gap-3 border-b-2 border-[#141312] pb-3 font-mono text-[10.5px] tracking-[0.18em] uppercase'>
            <span className='font-semibold'>Docs / API Reference — V1.0</span>
            <span className='flex items-center gap-1.5'>
              <span className='inline-block size-1.5 rounded-full bg-[#E0281A]' />
              System Online
            </span>
            <span className='text-[#5B5B54]'>2026 — Vol.2</span>
          </div>
        </div>
        <div className='mx-auto flex max-w-[1440px] gap-10 px-4 pb-2 sm:px-6 lg:px-8'>
          <aside className='hidden w-72 shrink-0 lg:block lg:border-r lg:border-[#141312]/15 lg:pr-6'>
            <div className='sticky top-20 space-y-5 pb-10 text-sm'>
              <div>
                <div className='mb-1 text-[15px] font-semibold'>API 文档</div>
                <div className='text-[11.5px] leading-relaxed text-[#5B5B54]'>
                  左侧找能力，右侧看参数与示例
                </div>
              </div>

              <div className='relative'>
                <Search className='text-muted-foreground absolute top-2.5 left-2.5 size-3.5' />
                <input
                  value={term}
                  onChange={(event) => setTerm(event.target.value)}
                  placeholder='搜索模型名称或 ID'
                  className='h-9 w-full rounded-none border border-[#141312]/25 bg-white pr-3 pl-8 text-xs outline-none focus:border-[#141312] dark:bg-card'
                />
              </div>

              <nav className='space-y-0.5'>
                {NAV.map((item) => (
                  <a
                    key={item.id}
                    href={`#${item.id}`}
                    className={cn(
                      'block border-l-2 py-1.5 pr-2 pl-2.5 text-[13px] transition-colors',
                      activeSection === item.id
                        ? 'border-[#E0281A] font-semibold text-[#141312]'
                        : 'border-transparent text-[#6E6E66] hover:text-[#141312]'
                    )}
                  >
                    {item.label}
                  </a>
                ))}
              </nav>

              <div className='border-t pt-4'>
                <div className='mb-2 flex items-center justify-between'>
                  <span className='text-[13px] font-medium'>模型目录</span>
                  <span className='text-muted-foreground text-[11px]'>
                    {models.length} 个
                  </span>
                </div>
                <div className='space-y-0.5'>
                  {KIND_ORDER.filter((k) => (counts[k] || 0) > 0).map((k) => {
                    const expanded = !!openKinds[k]
                    return (
                      <div key={k}>
                        <button
                          type='button'
                          onClick={() =>
                            setOpenKinds((prev) => ({ ...prev, [k]: !prev[k] }))
                          }
                          className={cn(
                            'flex w-full items-center justify-between rounded-none px-2 py-1.5 text-[13px] transition-colors',
                            kind === k
                              ? 'bg-muted text-foreground'
                              : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'
                          )}
                        >
                          <span className='flex items-center gap-1'>
                            <ChevronRight
                              className={cn(
                                'size-3 shrink-0 transition-transform',
                                expanded && 'rotate-90'
                              )}
                            />
                            {KIND_LABEL[k]}
                          </span>
                          <span className='text-[11px] opacity-70'>
                            {counts[k]}
                          </span>
                        </button>

                        {expanded && (
                          <div className='mt-0.5 mb-1 ml-2 space-y-0.5 border-l pl-2'>
                            {(tree[k] || []).map(([vendor, list]) => {
                              const vkey = `${k}:${vendor}`
                              const vopen = !!openVendors[vkey]
                              return (
                                <div key={vendor}>
                                  <button
                                    type='button'
                                    onClick={() =>
                                      setOpenVendors((prev) => ({
                                        ...prev,
                                        [vkey]: !prev[vkey],
                                      }))
                                    }
                                    className='flex w-full items-center justify-between px-1.5 py-1 text-[12.5px] text-[#6E6E66] hover:text-[#141312]'
                                  >
                                    <span className='flex items-center gap-1'>
                                      <ChevronRight
                                        className={cn(
                                          'size-3 shrink-0 transition-transform',
                                          vopen && 'rotate-90'
                                        )}
                                      />
                                      {vendor}
                                    </span>
                                    <span className='text-[10.5px] opacity-60'>
                                      {list.length}
                                    </span>
                                  </button>

                                  {vopen && (
                                    <div className='mb-1 ml-2.5 space-y-px border-l pl-2'>
                                      {list.map((model) => (
                                        <button
                                          key={model.model_name}
                                          type='button'
                                          onClick={() => {
                                            setActive(model)
                                            document
                                              .getElementById('models')
                                              ?.scrollIntoView({ behavior: 'smooth' })
                                          }}
                                          className='block w-full truncate px-1.5 py-1 text-left font-mono text-[11px] text-[#6E6E66] hover:text-[#E0281A]'
                                        >
                                          {model.model_name}
                                        </button>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          </aside>

          <main className='min-w-0 flex-1 space-y-10 pb-16'>
            <header className='space-y-5'>
              <div className='text-muted-foreground font-mono text-[11px] tracking-[0.2em] uppercase'>
                RelayCat API
              </div>
              <h1 className='max-w-4xl text-[34px] leading-[1.08] font-extrabold tracking-tight sm:text-[52px]'>
                图片、视频、
                <br />
                <span className='text-[#E0281A]'>语言与音频</span>模型 API
              </h1>
              <p className='text-muted-foreground max-w-3xl text-[15px] leading-relaxed'>
                一个 Base URL，兼容 OpenAI / Claude / Gemini 三种协议。把官方 SDK 的
                base_url 换成本站地址即可直接使用，无需改动业务代码。
              </p>

              <div className='grid max-w-xl grid-cols-3 gap-6 py-2'>
                <div>
                  <div className='font-mono text-[32px] font-bold tracking-tight'>
                    {models.length || '—'}
                  </div>
                  <div className='text-muted-foreground mt-0.5 text-[12px]'>
                    上架模型
                  </div>
                </div>
                <div>
                  <div className='font-mono text-[32px] font-bold tracking-tight'>
                    {modalities || '—'}
                  </div>
                  <div className='text-muted-foreground mt-0.5 text-[12px]'>
                    能力模态
                  </div>
                </div>
                <div>
                  <div className='font-mono text-[32px] font-bold tracking-tight'>11</div>
                  <div className='text-muted-foreground mt-0.5 text-[12px]'>
                    调用端点
                  </div>
                </div>
              </div>

              <div className='flex flex-wrap items-center gap-2 text-[12px]'>
                <span className='inline-flex items-center gap-1.5 border border-[#141312]/25 bg-white px-2.5 py-1.5 font-mono text-[11px] dark:bg-card'>
                  <Layers className='size-3.5 opacity-60' />
                  <span className='font-mono'>https://relaycat.best</span>
                </span>
                <span className='inline-flex items-center gap-1.5 border border-[#141312]/25 bg-white px-2.5 py-1.5 font-mono text-[11px] dark:bg-card'>
                  <Sparkles className='size-3.5 opacity-60' />
                  Bearer sk-…
                </span>
                <span className='text-[11px] text-[#5B5B54]'>
                  图片转存 CDN · 错误统一遮罩
                </span>
              </div>
            </header>

            <Section id='quickstart' title='快速开始' kicker='01 · Getting started'>
              <p className='text-muted-foreground text-sm leading-relaxed'>
                控制台 → 令牌 → 新建，复制 <code>sk-</code> 开头的 Key。
                令牌决定可用模型、额度和限流；不同权限的令牌看到的模型不同。
              </p>
              <CodeBlock
                path='GET /v1/models'
                code={`curl https://relaycat.best/v1/models \\\n  -H "Authorization: Bearer sk-你的令牌"`}
              />
              <CodeBlock
                path='POST /v1/chat/completions'
                code={`curl https://relaycat.best/v1/chat/completions \\\n  -H "Authorization: Bearer ***" \\\n  -H "Content-Type: application/json" \\\n  -d '{\n    "model": "deepseek-v4.1-flash",\n    "messages": [{"role": "user", "content": "你好"}]\n  }'`}
              />
              <CodeBlock
                lang='python'
                path='Python SDK'
                code={`from openai import OpenAI

client = OpenAI(
    base_url="https://relaycat.best/v1",
    api_key="sk-你的令牌",
)

resp = client.chat.completions.create(
    model="deepseek-v4.1-flash",
    messages=[{"role": "user", "content": "你好"}],
)
print(resp.choices[0].message.content)`}
              />
              <CodeBlock
                lang='javascript'
                path='Node.js SDK'
                code={`import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "https://relaycat.best/v1",
  apiKey: process.env.RELAYCAT_API_KEY,
});

const resp = await client.chat.completions.create({
  model: "deepseek-v4.1-flash",
  messages: [{ role: "user", content: "你好" }],
});
console.log(resp.choices[0].message.content);`}
              />
            </Section>

            <Section id='auth' title='认证与令牌' kicker='02 · Auth'>
              <ParamTable
                rows={[
                  ['Bearer', 'Authorization: Bearer sk-…', 'OpenAI / 通用'],
                  ['Claude', 'x-api-key + anthropic-version', '/v1/messages'],
                  ['Gemini', '?key=sk-… 或 x-goog-api-key', '/v1beta/…'],
                ]}
              />
              <p className='text-muted-foreground text-sm leading-relaxed'>
                模型按令牌权限开放：令牌没有该模型权限时返回 403，请联系客服开通。
              </p>
            </Section>

            <Section id='endpoints' title='端点一览' kicker='03 · Endpoints'>
              <ParamTable
                rows={[
                  ['POST', '/v1/chat/completions', '对话补全（支持流式）'],
                  ['POST', '/v1/responses', 'OpenAI Responses 格式'],
                  ['POST', '/v1/messages', 'Claude Messages 格式'],
                  ['POST', '/v1/images/generations', '文生图 / 异步生图'],
                  ['POST', '/v1/images/edits', '图生图 / 参考图编辑'],
                  ['GET', '/v1/images/generations/{task_id}', '查询异步生图任务'],
                  ['POST', '/mj/submit/imagine', 'Midjourney 绘图'],
                  ['GET', '/mj/task/{id}/fetch', 'Midjourney 任务进度'],
                  ['POST', '/v1/videos', '视频任务提交'],
                  ['GET', '/v1/videos/{id}', '查询视频任务'],
                  ['GET', '/v1/videos/{id}/content', '下载视频'],
                  ['POST', '/v1/embeddings', '文本向量'],
                  ['GET', '/v1/models', '可用模型列表'],
                ]}
              />
            </Section>

            <Section id='images' title='图片生成与编辑' kicker='04 · Images'>
              <h3 className='mb-1 text-[15px] font-medium'>文生图</h3>
              <CodeBlock
                path='POST /v1/images/generations'
                code={`curl https://relaycat.best/v1/images/generations \\\n  -H "Authorization: Bearer ***" \\\n  -H "Content-Type: application/json" \\\n  -d '{"model":"nano-banana-2.1","prompt":"一只坐在窗台上的橘猫，胶片质感","n":1}'`}
              />
              <CodeBlock
                lang='json'
                path='响应'
                code={`{
  "created": 1793592571,
  "data": [{ "url": "https://cdn.relaycat.best/relay/2026/11/02/xxxx.png" }]
}`}
              />

              <h3 className='mt-8 mb-1 text-[15px] font-medium'>
                图生图 / 参考图
              </h3>
              <CodeBlock
                path='POST /v1/images/edits'
                code={`curl https://relaycat.best/v1/images/edits \\\n  -H "Authorization: Bearer ***" \\\n  -F model=nano-banana-2.1 \\\n  -F prompt="把背景换成海边日落" \\\n  -F "image[]=@ref1.png" \\\n  -F "image[]=@ref2.png"`}
              />

              <h3 className='mt-8 mb-1 text-[15px] font-medium'>参数</h3>
              <ParamTable rows={IMAGE_PARAMS} />
              <p className='text-muted-foreground text-sm leading-relaxed'>
                图片统一转存到本站 CDN（cdn.relaycat.best），链接长期有效。
              </p>

              <div id='async-image' className='scroll-mt-24'>
                <h3 className='mt-10 mb-1 text-[15px] font-medium'>
                  异步生图（推荐给下游平台）
                </h3>
                <p className='text-muted-foreground mb-2 text-sm leading-relaxed'>
                  图片生成通常要 20–120 秒。请求体加 <code>"async": true</code>{' '}
                  后接口立即返回任务号，由你的平台自行轮询，避免长连接被超时切断。
                </p>

                <h4 className='mt-5 mb-1 text-sm font-medium'>1. 提交任务</h4>
                <CodeBlock
                  path='POST /v1/images/generations'
                  code={`curl https://relaycat.best/v1/images/generations \\\n  -H "Authorization: Bearer ***" \\\n  -H "Content-Type: application/json" \\\n  -d '{"model":"gpt-image-2.5","prompt":"一只坐在窗台上的橘猫","async":true}'`}
                />
                <CodeBlock
                  lang='json'
                  path='202 Accepted'
                  code={`{
  "object": "image.task",
  "task_id": "imgtask_5036116a-1750-4903-8ef5-3f47bee0be74",
  "status": "pending",
  "model": "gpt-image-2.5",
  "created_at": 1795066979
}`}
                />

                <h4 className='mt-5 mb-1 text-sm font-medium'>2. 轮询结果</h4>
                <CodeBlock
                  path='GET /v1/images/generations/{task_id}'
                  code={`curl https://relaycat.best/v1/images/generations/imgtask_5036116a-... \\\n  -H "Authorization: Bearer ***"`}
                />
                <CodeBlock
                  lang='json'
                  path='完成'
                  code={`{
  "object": "image.task",
  "task_id": "imgtask_5036116a-...",
  "status": "succeeded",
  "completed_at": 1795067004,
  "response": {
    "data": [{ "url": "https://cdn.relaycat.best/relay/2026/11/19/xxxx.png" }]
  }
}`}
                />

                <ParamTable
                  rows={[
                    ['pending', '已入队，等待执行', '继续轮询'],
                    ['processing', '正在生成', '继续轮询'],
                    ['succeeded', '已完成，图片在 response 字段', '停止轮询'],
                    ['failed', '失败，原因在 error.message', '停止轮询'],
                  ]}
                />
                <p className='text-muted-foreground text-sm leading-relaxed'>
                  建议每 3–5 秒轮询一次。单用户最多 20 个排队任务（超出返回 429），
                  结果保留 3 天。异步仅支持 JSON 的 /v1/images/generations；
                  multipart 的 /v1/images/edits 请继续用同步模式。
                </p>
              </div>
            </Section>

            <Section id='video' title='视频生成' kicker='05 · Video'>
              <p className='text-muted-foreground text-sm leading-relaxed'>
                视频为异步任务：提交拿到 id，轮询查询，完成后通过 content
                接口下载。
              </p>
              <CodeBlock
                path='三步完成'
                code={`# 1) 提交\ncurl https://relaycat.best/v1/videos \\\n  -H "Authorization: Bearer ***" \\\n  -H "Content-Type: application/json" \\\n  -d '{"model":"wan-3.0","prompt":"海浪拍打礁石的慢镜头","seconds":5}'\n\n# 2) 查询（queued / in_progress / completed / failed）\ncurl https://relaycat.best/v1/videos/$TASK_ID \\\n  -H "Authorization: Bearer ***"\n\n# 3) 下载\ncurl -L "https://relaycat.best/v1/videos/$TASK_ID/content" \\\n  -H "Authorization: Bearer ***" -o out.mp4`}
              />

              <h3 className='mt-8 mb-1 text-[15px] font-medium'>wan-3.0 参数</h3>
              <ParamTable
                rows={[
                  ['model', 'wan-3.0', '必填'],
                  ['prompt', '文本提示词', '必填'],
                  ['seconds', '3 – 15 的整数', '默认 5'],
                  ['resolution', '480p / 720p / 1080p', '默认 720p'],
                  ['aspect_ratio', '16:9 / 9:16 / 1:1 / adaptive', '默认 16:9'],
                  [
                    'size',
                    '1280x720、720x1280、1920x1080 等（替代 resolution+aspect）',
                    '可选',
                  ],
                  ['image', '参考图 URL，最多 10 张', '可选'],
                ]}
              />
              <CodeBlock
                path='POST /v1/videos'
                code={`curl https://relaycat.best/v1/videos \\\n  -H "Authorization: Bearer ***" \\\n  -H "Content-Type: application/json" \\\n  -d '{\n    "model": "wan-3.0",\n    "prompt": "海浪拍打礁石的慢镜头，电影质感",\n    "seconds": 5,\n    "resolution": "1080p",\n    "aspect_ratio": "16:9"\n  }'`}
              />
              <p className='text-muted-foreground text-sm leading-relaxed'>
                参考图直接传 URL（JSON 格式，不支持 multipart）；参考视频暂不支持。
                参数越界会直接报错，不会自动降级。
              </p>
            </Section>

            <Section id='gpt' title='GPT 系列（Codex 架构）' kicker='06 · GPT'>
              <p className='text-muted-foreground text-sm leading-relaxed'>
                这一组模型走 Codex 兼容接口，支持思考（reasoning），适合代码生成、复杂推理和长任务。
                模型：
                {['gpt-5.6-sol', 'gpt-6', 'gpt-6.1-sol', 'gpt-6-astra', 'gpt-6-sol'].map(
                  (name) => (
                    <code
                      key={name}
                      className='mx-1 border border-[#141312]/20 px-1.5 py-0.5 font-mono text-[11.5px]'
                    >
                      {name}
                    </code>
                  )
                )}
              </p>
              <ParamTable rows={CHAT_PARAMS} />
              <CodeBlock
                path='POST /v1/chat/completions'
                code={`curl https://relaycat.best/v1/chat/completions \\\n  -H "Authorization: Bearer ***" \\\n  -H "Content-Type: application/json" \\\n  -d '{\n    "model": "gpt-6.1-sol",\n    "messages": [{"role": "user", "content": "用 Python 实现一个 LRU 缓存"}],\n    "max_tokens": 4096,\n    "reasoning_effort": "high",\n    "stream": true\n  }'`}
              />
              <div className='my-4 border-2 border-[#141312] bg-white p-4 text-sm shadow-[4px_4px_0_#E0281A] dark:bg-card'>
                <p className='mb-2 font-medium'>注意事项</p>
                <ul className='text-muted-foreground list-inside list-disc space-y-1.5 leading-relaxed'>
                  <li>
                    该组模型每次请求会附带约 <b>1.8 万 token</b> 的系统上下文，
                    按 token 计费时成本较高，建议按次计费或控制调用频率。
                  </li>
                  <li>
                    默认不开启思考；需要时传 <code>reasoning_effort</code>。
                    思考会显著增加耗时（10–40 秒）和 token 消耗。
                  </li>
                  <li>
                    使用 <code>max</code> 档位时把 <code>max_tokens</code> 提到
                    16384 以上，否则预算可能被思考占满、正文为空。
                  </li>
                </ul>
              </div>
            </Section>

            <Section id='models' title='模型目录' kicker='07 · Models'>
              {active ? (
                <ModelDetail
                  model={active}
                  doc={modelDocs?.[active.model_name]}
                  onBack={() => setActive(null)}
                />
              ) : (
                <>
              <div className='mb-4 flex flex-wrap items-center gap-2'>
                {(['all', ...KIND_ORDER] as Array<Kind | 'all'>).map((item) => (
                  <button
                    key={item}
                    type='button'
                    onClick={() => setKind(item)}
                    className={cn(
                      'border-2 px-3 py-1 font-mono text-[11px] tracking-wider uppercase transition-colors',
                      kind === item
                        ? 'border-[#141312] bg-[#141312] text-[#F4F2EC]'
                        : 'border-[#141312]/25 text-[#6E6E66] hover:border-[#141312] hover:text-[#141312]'
                    )}
                  >
                    {item === 'all' ? '全部' : KIND_LABEL[item]}
                    <span className='ml-1 opacity-60'>{counts[item] || 0}</span>
                  </button>
                ))}
                <span className='text-muted-foreground ml-auto text-xs'>
                  {rows.length} 个结果
                </span>
              </div>

              <div className='grid gap-3 sm:grid-cols-2 xl:grid-cols-3'>
                {rows.map((model) => {
                  const k = modelKind(model)
                  return (
                    <button
                      key={model.model_name}
                      type='button'
                      onClick={() => setActive(model)}
                      className='flex flex-col gap-2 rounded-none border-2 border-[#141312] bg-white p-3.5 text-left text-[#141312] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[5px_5px_0_#E0281A] dark:bg-card dark:text-foreground'
                    >
                      <div className='truncate font-mono text-[13px] font-medium'>
                        {model.model_name}
                      </div>
                      <div className='text-muted-foreground line-clamp-2 min-h-[2.4em] text-[11px] leading-snug'>
                        {cleanText(model.description) || '兼容 OpenAI 协议，直接调用'}
                      </div>
                      <div className='flex flex-wrap gap-1'>
                        {tagsFor(model, k).map((tag) => (
                          <span
                            key={tag}
                            className='border border-[#141312]/20 px-1.5 py-0.5 font-mono text-[10px] tracking-wider uppercase text-[#5B5B54]'
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                      <div className='text-muted-foreground mt-1 flex items-center justify-between gap-2 border-t pt-2 text-[11px]'>
                        <span className='truncate font-mono'>
                          {endpointForModel(model, k)}
                        </span>
                        <span className='shrink-0'>{priceLabel(model)}</span>
                      </div>
                    </button>
                  )
                })}
              </div>
              {rows.length === 0 && (
                <div className='border border-dashed border-[#141312]/30 py-12 text-center text-sm text-[#5B5B54]'>
                  没有匹配的模型
                </div>
              )}
                </>
              )}
            </Section>

            <Section id='errors' title='错误码' kicker='08 · Errors'>
              <ParamTable
                rows={[
                  ['400', '参数错误 / 内容被拦截', '检查请求体；内容拦截需调整提示词'],
                  ['401', '令牌无效', '检查 sk- 令牌与请求头'],
                  ['403', '分组无权限 / 额度不足', '换对应分组令牌或充值'],
                  ['404', '模型不存在', '核对模型名，见模型目录'],
                  ['429', '触发限流', '指数退避后重试'],
                  ['500 / 503', '上游暂时不可用', '重试；持续失败请联系客服'],
                  ['524', '请求超时', '图像/视频耗时较长，加大超时或改异步'],
                ]}
              />
              <p className='text-muted-foreground text-sm leading-relaxed'>
                错误响应统一为 OpenAI 格式：
                <code className='mx-1 border border-[#141312]/20 px-1.5 py-0.5 font-mono text-[11.5px]'>
                  {'{"error":{"message":"…","type":"…","code":"…"}}'}
                </code>
                ，不包含上游渠道信息。
              </p>
            </Section>

            <Section id='faq' title='常见问题' kicker='09 · FAQ'>
              <div className='grid gap-4 sm:grid-cols-2'>
                {[
                  [
                    '为什么返回 403？',
                    '当前令牌没有该模型的权限。换一个有权限的令牌，或联系客服开通。',
                  ],
                  [
                    '图片链接会过期吗？',
                    '不会。图片会转存到本站 CDN，返回的 cdn.relaycat.best 链接长期可用。',
                  ],
                  [
                    '图像 / 视频很慢怎么办？',
                    '单张图像通常 10–60 秒，视频需要轮询。客户端超时建议设 300 秒以上，或改用异步生图。',
                  ],
                  [
                    '支持并发吗？',
                    '支持。上限取决于令牌分组，大批量任务建议客户端做队列（并发 10–20 起步，按报错调整）。',
                  ],
                ].map(([q, a]) => (
                  <div key={q} className='border border-[#141312]/20 bg-white p-4 dark:bg-card'>
                    <div className='text-sm font-medium'>{q}</div>
                    <p className='text-muted-foreground mt-1.5 text-[13px] leading-relaxed'>
                      {a}
                    </p>
                  </div>
                ))}
              </div>
            </Section>

            <footer className='text-muted-foreground border-t pt-6 text-xs'>
              最后更新：2026-11-26 · 文档随模型上下架自动同步
            </footer>
          </main>
        </div>
      </div>


    </PublicLayout>
  )
}
