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
import { Check, Copy, Search } from 'lucide-react'
import { useMemo, useState } from 'react'

import { PublicLayout } from '@/components/layout'
import { getPricing } from '@/features/pricing/api'
import type { PricingModel } from '@/features/pricing/types'
import { cn } from '@/lib/utils'

type Kind = 'chat' | 'image' | 'video' | 'audio' | 'embedding'

const KIND_LABEL: Record<Kind, string> = {
  chat: '对话',
  image: '图片',
  video: '视频',
  audio: '音频',
  embedding: '向量',
}

const KIND_ORDER: Kind[] = ['chat', 'image', 'video', 'audio', 'embedding']
const TABS: Array<Kind | 'all'> = ['all', ...KIND_ORDER]

const VIDEO_HINTS = [
  'seedance',
  'minimax-h',
  'wan3',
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

function priceLabel(model: PricingModel) {
  if (model.quota_type === 1 && model.model_price) {
    return `$${model.model_price} / 次`
  }
  return '按 Token'
}

function CodeBlock({ code, lang }: { code: string; lang?: string }) {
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
    <div className='bg-muted/40 relative my-3 rounded-lg border'>
      {lang && (
        <span className='text-muted-foreground absolute top-2 left-3 text-[11px] tracking-wide uppercase'>
          {lang}
        </span>
      )}
      <button
        type='button'
        onClick={copy}
        className='text-muted-foreground hover:text-foreground absolute top-2 right-2 inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px]'
      >
        {copied ? <Check className='size-3' /> : <Copy className='size-3' />}
        {copied ? '已复制' : '复制'}
      </button>
      <pre className='overflow-x-auto p-4 pt-8 font-mono text-[12.5px] leading-relaxed'>
        <code>{code}</code>
      </pre>
    </div>
  )
}

function Section({
  id,
  title,
  children,
}: {
  id: string
  title: string
  children: React.ReactNode
}) {
  return (
    <section id={id} className='scroll-mt-24 border-t pt-8'>
      <h2 className='mb-3 text-xl font-semibold tracking-tight'>{title}</h2>
      {children}
    </section>
  )
}

const NAV = [
  { id: 'quickstart', label: '快速开始' },
  { id: 'auth', label: '认证' },
  { id: 'endpoints', label: '端点一览' },
  { id: 'images', label: '图片生成' },
  { id: 'async-image', label: '异步生图' },
  { id: 'video', label: '视频生成' },
  { id: 'gpt', label: 'GPT 系列' },
  { id: 'models', label: '模型目录' },
  { id: 'errors', label: '错误码' },
  { id: 'faq', label: '常见问题' },
]

export function DocsPage() {
  const { data } = useQuery({
    queryKey: ['docs-pricing'],
    queryFn: getPricing,
    staleTime: 5 * 60 * 1000,
  })
  const models = data?.data ?? []

  const [kind, setKind] = useState<Kind | 'all'>('all')
  const [term, setTerm] = useState('')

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

  return (
    <PublicLayout>
      <div className='mx-auto flex max-w-6xl gap-10 px-4 py-10 sm:px-6'>
        <aside className='hidden w-44 shrink-0 lg:block'>
          <div className='sticky top-24 space-y-1 text-sm'>
            <div className='text-muted-foreground mb-3 text-xs tracking-widest uppercase'>
              API 文档
            </div>
            {NAV.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                className='text-muted-foreground hover:text-foreground hover:bg-muted/60 block rounded-md px-3 py-1.5'
              >
                {item.label}
              </a>
            ))}
          </div>
        </aside>

        <main className='min-w-0 flex-1 space-y-10'>
          <header className='space-y-3'>
            <h1 className='text-3xl font-bold tracking-tight'>API 文档</h1>
            <p className='text-muted-foreground'>
              一个 Base URL，兼容 OpenAI / Claude / Gemini
              三种协议。把官方 SDK 的 base_url 换成本站地址即可直接使用。
            </p>
            <div className='grid gap-3 sm:grid-cols-2 lg:grid-cols-4'>
              <div className='rounded-lg border p-3'>
                <div className='text-muted-foreground text-xs'>Base URL</div>
                <div className='mt-1 font-mono text-sm'>https://relaycat.best</div>
              </div>
              <div className='rounded-lg border p-3'>
                <div className='text-muted-foreground text-xs'>协议</div>
                <div className='mt-1 text-sm'>OpenAI · Claude · Gemini</div>
              </div>
              <div className='rounded-lg border p-3'>
                <div className='text-muted-foreground text-xs'>认证</div>
                <div className='mt-1 font-mono text-sm'>Bearer sk-…</div>
              </div>
              <div className='rounded-lg border p-3'>
                <div className='text-muted-foreground text-xs'>模型数</div>
                <div className='mt-1 text-sm'>{models.length || '—'} 个</div>
              </div>
            </div>
          </header>

          <Section id='quickstart' title='快速开始'>
            <p className='text-muted-foreground text-sm'>
              控制台 → 令牌 → 新建，复制 <code>sk-</code>{' '}
              开头的 Key。令牌决定可用分组、额度和限流。
            </p>
            <CodeBlock
              lang='bash'
              code={`curl https://relaycat.best/v1/chat/completions \\
  -H "Authorization: Bearer $RELAYCAT_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "deepseek-v4.1-flash",
    "messages": [{"role": "user", "content": "你好"}]
  }'`}
            />
            <CodeBlock
              lang='python'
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
              code={`import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "https://relaycat.best/v1",
  apiKey: process.env.RELAYCAT_KEY,
});

const resp = await client.chat.completions.create({
  model: "deepseek-v4.1-flash",
  messages: [{ role: "user", content: "你好" }],
});
console.log(resp.choices[0].message.content);`}
            />
          </Section>

          <Section id='auth' title='认证'>
            <div className='overflow-x-auto'>
              <table className='w-full text-sm'>
                <thead>
                  <tr className='border-b text-left'>
                    <th className='py-2 pr-4'>方式</th>
                    <th className='py-2 pr-4'>写法</th>
                    <th className='py-2'>用于</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className='border-b'>
                    <td className='py-2 pr-4'>Bearer</td>
                    <td className='py-2 pr-4 font-mono text-xs'>
                      Authorization: Bearer sk-…
                    </td>
                    <td className='py-2'>OpenAI / 通用</td>
                  </tr>
                  <tr className='border-b'>
                    <td className='py-2 pr-4'>Claude</td>
                    <td className='py-2 pr-4 font-mono text-xs'>
                      x-api-key + anthropic-version
                    </td>
                    <td className='py-2'>/v1/messages</td>
                  </tr>
                  <tr>
                    <td className='py-2 pr-4'>Gemini</td>
                    <td className='py-2 pr-4 font-mono text-xs'>
                      ?key=sk-… 或 x-goog-api-key
                    </td>
                    <td className='py-2'>/v1beta/…</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className='text-muted-foreground mt-3 text-sm'>
              令牌按分组授权：模型只在你令牌所属分组下可用，否则返回 403。模型目录里的「分组」即开放范围。
            </p>
          </Section>

          <Section id='endpoints' title='端点一览'>
            <div className='overflow-x-auto'>
              <table className='w-full text-sm'>
                <thead>
                  <tr className='border-b text-left'>
                    <th className='py-2 pr-4'>方法</th>
                    <th className='py-2 pr-4'>路径</th>
                    <th className='py-2'>说明</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ['POST', '/v1/chat/completions', '对话补全（支持流式）'],
                    ['POST', '/v1/responses', 'OpenAI Responses 格式'],
                    ['POST', '/v1/messages', 'Claude Messages 格式'],
                    ['POST', '/v1/images/generations', '文生图'],
                    ['POST', '/v1/images/edits', '图生图 / 参考图编辑'],
                    ['GET', '/v1/images/generations/{task_id}', '查询异步生图任务'],
                    ['POST', '/v1/videos', '视频任务提交'],
                    ['GET', '/v1/videos/{id}', '查询视频任务'],
                    ['GET', '/v1/videos/{id}/content', '下载视频'],
                    ['POST', '/v1/embeddings', '文本向量'],
                    ['GET', '/v1/models', '可用模型列表'],
                  ].map(([method, path, desc]) => (
                    <tr key={path} className='border-b last:border-0'>
                      <td className='text-muted-foreground py-2 pr-4 font-mono text-xs'>
                        {method}
                      </td>
                      <td className='py-2 pr-4 font-mono text-xs'>{path}</td>
                      <td className='py-2'>{desc}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          <Section id='images' title='图片生成与编辑'>
            <h3 className='mb-2 font-medium'>文生图</h3>
            <CodeBlock
              lang='bash'
              code={`curl https://relaycat.best/v1/images/generations \\
  -H "Authorization: Bearer $RELAYCAT_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"model":"nano-banana-2.1","prompt":"一只坐在窗台上的橘猫，胶片质感","n":1,"size":"1024x1024"}'`}
            />
            <CodeBlock
              lang='json'
              code={`{
  "created": 1793592571,
  "data": [{ "url": "https://cdn.relaycat.best/relay/2026/11/02/xxxx.png" }]
}`}
            />
            <h3 className='mt-6 mb-2 font-medium'>图生图 / 参考图</h3>
            <CodeBlock
              lang='bash'
              code={`curl https://relaycat.best/v1/images/edits \\
  -H "Authorization: Bearer $RELAYCAT_KEY" \\
  -F model=nano-banana-2.1 \\
  -F prompt="把背景换成海边日落" \\
  -F "image[]=@ref1.png" \\
  -F "image[]=@ref2.png"`}
            />
            <div className='mt-3 overflow-x-auto'>
              <table className='w-full text-sm'>
                <thead>
                  <tr className='border-b text-left'>
                    <th className='py-2 pr-4'>参数</th>
                    <th className='py-2 pr-4'>类型</th>
                    <th className='py-2'>说明</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ['model', 'string', '必填，见模型目录'],
                    ['prompt', 'string', '必填，提示词'],
                    ['image[]', 'file', '参考图，可多张（上限以模型描述为准）'],
                    ['size', 'string', '如 1024x1024、768x1360，部分模型支持 1K/2K/4K'],
                    ['quality', 'string', 'standard / high / auto'],
                    ['n', 'int', '生成张数，默认 1'],
                    ['response_format', 'string', 'url（默认）或 b64_json'],
                    ['stream', 'bool', 'SSE 流式出图（部分模型支持）'],
                    ['async', 'bool', '异步模式，立即返回 task_id，见下方「异步生图」'],
                  ].map(([name, type, desc]) => (
                    <tr key={name} className='border-b last:border-0'>
                      <td className='py-2 pr-4 font-mono text-xs'>{name}</td>
                      <td className='text-muted-foreground py-2 pr-4 text-xs'>
                        {type}
                      </td>
                      <td className='py-2'>{desc}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className='text-muted-foreground mt-3 text-sm'>
              图片统一转存到本站 CDN（cdn.relaycat.best），链接长期有效。
            </p>

            <div id='async-image' className='scroll-mt-24'>
              <h3 className='mt-8 mb-2 font-medium'>异步生图（推荐给下游平台）</h3>
              <p className='text-muted-foreground mb-2 text-sm'>
                图片生成通常要 20–120 秒。请求体加 {'"async": true'} 后接口立即返回任务号，
                由你的平台自行轮询，避免长连接被超时切断。
              </p>
              <h4 className='mt-4 mb-1 text-sm font-medium'>1. 提交任务</h4>
              <CodeBlock
                lang='bash'
                code={`curl https://relaycat.best/v1/images/generations \\
  -H "Authorization: Bearer ***" \\
  -H "Content-Type: application/json" \\
  -d '{"model":"gpt-image-2.5","prompt":"一只坐在窗台上的橘猫","async":true}'`}
              />
              <CodeBlock
                lang='json'
                code={`{
  "object": "image.task",
  "task_id": "imgtask_5036116a-1750-4903-8ef5-3f47bee0be74",
  "status": "pending",
  "model": "gpt-image-2.5",
  "created_at": 1795066979
}`}
              />
              <h4 className='mt-4 mb-1 text-sm font-medium'>2. 轮询结果</h4>
              <CodeBlock
                lang='bash'
                code={`curl https://relaycat.best/v1/images/generations/imgtask_5036116a-... \\
  -H "Authorization: Bearer ***"`}
              />
              <CodeBlock
                lang='json'
                code={`{
  "object": "image.task",
  "task_id": "imgtask_5036116a-...",
  "status": "succeeded",
  "created_at": 1795066979,
  "completed_at": 1795067004,
  "response": {
    "created": 1795067004,
    "data": [{ "url": "https://cdn.relaycat.best/relay/2026/11/19/xxxx.png" }]
  }
}`}
              />
              <div className='mt-3 overflow-x-auto'>
                <table className='w-full text-sm'>
                  <thead>
                    <tr className='border-b text-left'>
                      <th className='py-2 pr-4'>status</th>
                      <th className='py-2'>含义</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      ['pending', '已入队，等待执行'],
                      ['processing', '正在生成'],
                      ['succeeded', '已完成，图片在 response 字段'],
                      ['failed', '失败，原因在 error.message'],
                    ].map(([name, desc]) => (
                      <tr key={name} className='border-b last:border-0'>
                        <td className='py-2 pr-4 font-mono text-xs'>{name}</td>
                        <td className='py-2'>{desc}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className='text-muted-foreground mt-3 text-sm'>
                建议每 3–5 秒轮询一次。单用户最多 20 个排队任务（超出返回 429），
                结果保留 3 天。异步仅支持 JSON 的 /v1/images/generations；
                multipart 的 /v1/images/edits 请继续用同步模式。
              </p>
            </div>
          </Section>

          <Section id='video' title='视频生成'>
            <p className='text-muted-foreground text-sm'>
              视频为异步任务：提交拿到 id，轮询查询，完成后通过 content 接口下载。
            </p>
            <CodeBlock
              lang='bash'
              code={`# 1) 提交
curl https://relaycat.best/v1/videos \\
  -H "Authorization: Bearer $RELAYCAT_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"model":"MiniMax-H3-1080p","prompt":"海浪拍打礁石的慢镜头","seconds":5}'

# 2) 查询（queued / in_progress / completed / failed）
curl https://relaycat.best/v1/videos/$TASK_ID \\
  -H "Authorization: Bearer $RELAYCAT_KEY"

# 3) 下载
curl -L "https://relaycat.best/v1/videos/$TASK_ID/content" \\
  -H "Authorization: Bearer $RELAYCAT_KEY" -o out.mp4`}
            />

            <h3 className='mt-6 mb-2 font-medium'>wan-3.0 参数</h3>
            <div className='mt-2 overflow-x-auto'>
              <table className='w-full text-sm'>
                <thead>
                  <tr className='border-b text-left'>
                    <th className='py-2 pr-4'>参数</th>
                    <th className='py-2 pr-4'>取值</th>
                    <th className='py-2'>默认</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ['model', 'wan-3.0', '必填'],
                    ['prompt', '文本提示词', '必填'],
                    ['seconds', '3 – 15 的整数', '5'],
                    ['resolution', '480p / 720p / 1080p', '720p'],
                    ['aspect_ratio', '16:9 / 9:16 / 1:1 / adaptive', '16:9'],
                    ['size', '1280x720、720x1280、1920x1080 等（可选，替代 resolution+aspect）', '—'],
                    ['image', '参考图 URL，最多 10 张', '—'],
                  ].map(([name, value, def]) => (
                    <tr key={name} className='border-b last:border-0'>
                      <td className='py-2 pr-4 font-mono text-xs'>{name}</td>
                      <td className='py-2 pr-4'>{value}</td>
                      <td className='text-muted-foreground py-2'>{def}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <CodeBlock
              lang='bash'
              code={`curl https://relaycat.best/v1/videos \\
  -H "Authorization: Bearer ***" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "wan-3.0",
    "prompt": "海浪拍打礁石的慢镜头，电影质感",
    "seconds": 5,
    "resolution": "1080p",
    "aspect_ratio": "16:9"
  }'`}
            />
            <p className='text-muted-foreground mt-2 text-sm'>
              参考图直接传 URL（JSON 格式，不支持 multipart）；参考视频暂不支持。
              参数越界会直接报错，不会自动降级。
            </p>
          </Section>

          <Section id='gpt' title='GPT 系列（Codex 架构）'>
            <p className='text-muted-foreground text-sm'>
              这一组模型走 Codex 兼容接口，支持思考（reasoning），适合代码生成、复杂推理和长任务。
              模型列表：{' '}
              <code className='rounded bg-muted px-1 py-0.5 text-xs'>gpt-5.6-sol</code>{' '}
              <code className='rounded bg-muted px-1 py-0.5 text-xs'>gpt-6</code>{' '}
              <code className='rounded bg-muted px-1 py-0.5 text-xs'>gpt-6.1-sol</code>{' '}
              <code className='rounded bg-muted px-1 py-0.5 text-xs'>gpt-6-astra</code>{' '}
              <code className='rounded bg-muted px-1 py-0.5 text-xs'>gpt-6-sol</code>
            </p>
            <h3 className='mt-5 mb-2 font-medium'>请求参数</h3>
            <div className='overflow-x-auto'>
              <table className='w-full text-sm'>
                <thead>
                  <tr className='border-b text-left'>
                    <th className='py-2 pr-4'>参数</th>
                    <th className='py-2 pr-4'>取值</th>
                    <th className='py-2'>说明</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ['model', '见上方模型列表', '必填'],
                    ['messages', 'OpenAI 消息数组', '必填'],
                    ['max_tokens', '整数', '输出上限，建议 ≥ 2048'],
                    ['reasoning_effort', 'none / low / medium / high / max', '默认 none；需要深度思考时显式指定'],
                    ['stream', 'true / false', '流式返回，长任务建议开启'],
                    ['temperature', '0 – 2', '推理类任务建议 0 – 0.3'],
                  ].map(([name, value, desc]) => (
                    <tr key={name} className='border-b last:border-0'>
                      <td className='py-2 pr-4 font-mono text-xs'>{name}</td>
                      <td className='py-2 pr-4'>{value}</td>
                      <td className='py-2'>{desc}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <h3 className='mt-5 mb-2 font-medium'>调用示例</h3>
            <CodeBlock
              lang='bash'
              code={`curl https://relaycat.best/v1/chat/completions \\
  -H "Authorization: Bearer ***" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "gpt-6.1-sol",
    "messages": [{"role": "user", "content": "用 Python 实现一个 LRU 缓存"}],
    "max_tokens": 4096,
    "reasoning_effort": "high",
    "stream": true
  }'`}
            />
            <div className='mt-4 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-sm'>
              <p className='mb-1 font-medium'>注意事项</p>
              <ul className='text-muted-foreground list-inside list-disc space-y-1'>
                <li>
                  该组模型基于 Codex 接口，每次请求会附带约 <b>1.8 万 token</b> 的系统上下文，
                  按 token 计费时成本较高，建议按次计费或控制调用频率。
                </li>
                <li>
                  默认不开启思考；需要时传 <code>reasoning_effort</code>。思考会显著增加耗时（10–40 秒）和 token 消耗。
                </li>
                <li>
                  使用 <code>max</code> 档位时请把 <code>max_tokens</code> 提到 16384 以上，否则预算可能被思考占满、正文为空。
                </li>
              </ul>
            </div>
          </Section>

          <Section id='models' title='模型目录'>
            <div className='mb-3 flex flex-wrap items-center gap-2'>
              {TABS.map((item) => (
                <button
                  key={item}
                  type='button'
                  onClick={() => setKind(item)}
                  className={cn(
                    'rounded-full border px-3 py-1 text-xs transition-colors',
                    kind === item
                      ? 'bg-foreground text-background border-foreground'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {item === 'all' ? '全部' : KIND_LABEL[item]}
                  <span className='ml-1 opacity-60'>{counts[item] || 0}</span>
                </button>
              ))}
              <div className='relative ml-auto'>
                <Search className='text-muted-foreground absolute top-2 left-2.5 size-3.5' />
                <input
                  value={term}
                  onChange={(event) => setTerm(event.target.value)}
                  placeholder='搜索模型…'
                  className='h-8 w-52 rounded-md border bg-transparent pr-3 pl-8 text-xs outline-none'
                />
              </div>
            </div>
            <div className='overflow-x-auto rounded-lg border'>
              <table className='w-full text-sm'>
                <thead className='bg-muted/40'>
                  <tr className='text-left'>
                    <th className='px-3 py-2 font-medium'>模型</th>
                    <th className='px-3 py-2 font-medium'>类型</th>
                    <th className='px-3 py-2 font-medium'>计费</th>
                    <th className='px-3 py-2 font-medium'>分组</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((model) => {
                    const k = modelKind(model)
                    return (
                      <tr key={model.model_name} className='border-t'>
                        <td className='px-3 py-2 align-top'>
                          <div className='font-mono text-xs'>
                            {model.model_name}
                          </div>
                          {model.description && (
                            <div className='text-muted-foreground mt-1 max-w-xl text-[11.5px] leading-relaxed'>
                              {model.description}
                            </div>
                          )}
                        </td>
                        <td className='px-3 py-2 align-top'>
                          <span className='bg-muted rounded px-1.5 py-0.5 text-[11px]'>
                            {KIND_LABEL[k]}
                          </span>
                        </td>
                        <td className='px-3 py-2 align-top text-xs whitespace-nowrap'>
                          {priceLabel(model)}
                        </td>
                        <td className='text-muted-foreground px-3 py-2 align-top text-[11px]'>
                          {(model.enable_groups || []).join('、')}
                        </td>
                      </tr>
                    )
                  })}
                  {rows.length === 0 && (
                    <tr>
                      <td
                        colSpan={4}
                        className='text-muted-foreground px-3 py-8 text-center text-sm'
                      >
                        没有匹配的模型
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Section>

          <Section id='errors' title='错误码'>
            <div className='overflow-x-auto'>
              <table className='w-full text-sm'>
                <thead>
                  <tr className='border-b text-left'>
                    <th className='py-2 pr-4'>HTTP</th>
                    <th className='py-2 pr-4'>含义</th>
                    <th className='py-2'>处理建议</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ['400', '参数错误 / 内容被拦截', '检查请求体；内容拦截需调整提示词'],
                    ['401', '令牌无效', '检查 sk- 令牌与请求头'],
                    ['403', '分组无权限 / 额度不足', '换对应分组令牌或充值'],
                    ['404', '模型不存在', '核对模型名，见模型目录'],
                    ['429', '触发限流', '指数退避后重试'],
                    ['500 / 503', '上游暂时不可用', '重试；持续失败请联系客服'],
                    ['524', '请求超时', '图像/视频耗时较长，加大超时或改异步'],
                  ].map(([code, meaning, action]) => (
                    <tr key={code} className='border-b last:border-0'>
                      <td className='py-2 pr-4 font-mono text-xs'>{code}</td>
                      <td className='py-2 pr-4'>{meaning}</td>
                      <td className='text-muted-foreground py-2'>{action}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          <Section id='faq' title='常见问题'>
            <div className='space-y-4 text-sm'>
              <div>
                <div className='font-medium'>为什么返回 403？</div>
                <p className='text-muted-foreground mt-1'>
                  令牌所属分组没有该模型的渠道。模型目录「分组」列列出了可用分组，换对应分组的令牌即可。
                </p>
              </div>
              <div>
                <div className='font-medium'>图片链接会过期吗？</div>
                <p className='text-muted-foreground mt-1'>
                  不会。生成的图片会转存到本站 CDN，返回的 cdn.relaycat.best 链接长期可用。
                </p>
              </div>
              <div>
                <div className='font-medium'>图像 / 视频很慢怎么办？</div>
                <p className='text-muted-foreground mt-1'>
                  单张图像通常 10–60 秒，视频按秒计费且需要轮询。客户端超时建议 300 秒以上。
                </p>
              </div>
              <div>
                <div className='font-medium'>支持并发吗？</div>
                <p className='text-muted-foreground mt-1'>
                  支持。上限取决于令牌分组与上游渠道，大批量任务建议客户端做队列（并发 10–20 起步，按报错调整）。
                </p>
              </div>
            </div>
          </Section>
        </main>
      </div>
    </PublicLayout>
  )
}
