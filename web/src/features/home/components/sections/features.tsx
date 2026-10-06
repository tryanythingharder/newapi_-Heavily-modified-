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
import {
  Coins,
  Gauge,
  Globe,
  KeyRound,
  Layers,
  MessageSquare,
} from 'lucide-react'

interface FeaturesProps {
  className?: string
}

/* 能力特稿（营销展示位文案，对齐 prototypes/type-magazine 首版） */
const ARTICLES = [
  {
    no: 'F.01',
    title: '统一接口',
    desc: 'OpenAI 格式通吃 200+ 模型。文本、图像、语音、Embedding，一个 SDK 全搞定，换模型只改一个字符串。',
    icon: Layers,
    dark: false,
  },
  {
    no: 'F.02',
    title: '透明计费',
    desc: '每一次调用的 token 用量与费用逐条可查，倍率公开，日志精确到分钟。看不见的加价，在这里不存在。',
    icon: Coins,
    dark: true,
  },
  {
    no: 'F.03',
    title: '智能路由',
    desc: '同模型多渠道自动择优，渠道故障秒级切换，重试策略可自定义。SLA 99.98%，写进合同的那种。',
    icon: Gauge,
    dark: false,
  },
  {
    no: 'F.04',
    title: '令牌管控',
    desc: '额度、有效期、模型白名单、IP 限制，每个令牌都是一枚可控的钥匙。',
    icon: KeyRound,
    dark: false,
  },
  {
    no: 'F.05',
    title: 'Playground',
    desc: '先试后买。网页里直接对比模型输出与价格，调好参数再上线。',
    icon: MessageSquare,
    dark: false,
  },
  {
    no: 'F.06',
    title: '开放生态',
    desc: '兼容 LobeChat、NextChat、沉浸式翻译等主流应用，填入令牌即用。',
    icon: Globe,
    dark: false,
  },
]

export function Features(_props: FeaturesProps) {
  return (
    <section className='relative z-10 px-6 py-20 md:py-24'>
      <div className='mx-auto max-w-6xl'>
        {/* 小节头：mono 眉线 + 墨色规则线 + 页码 */}
        <div className='mb-11 grid grid-cols-[auto_1fr_auto] items-end gap-7'>
          <span className='font-mono text-[11px] font-bold tracking-[0.16em] uppercase'>
            <span className='text-primary'>§01</span> FEATURES — 能力特稿
          </span>
          <div aria-hidden className='mb-2 border-t-2 border-foreground' />
          <span className='text-muted-foreground/60 font-mono text-[11px] font-bold tracking-[0.16em] uppercase'>
            P.02 — P.04
          </span>
        </div>

        <div className='grid grid-cols-1 gap-x-5 gap-y-8 md:grid-cols-3'>
          {ARTICLES.map((a) => {
            const Icon = a.icon
            return (
              <article
                key={a.no}
                className={`border-t-2 px-1 pt-6 pb-8 transition-colors duration-150 ${
                  a.dark
                    ? 'hover:bg-primary border-foreground bg-foreground text-background px-5'
                    : 'hover:bg-card border-foreground'
                }`}
              >
                <span
                  className={`font-mono text-[13px] font-extrabold tracking-[0.1em] ${
                    a.dark ? 'text-background' : 'text-primary'
                  }`}
                >
                  {a.no}
                </span>
                <h3 className='mt-4 mb-3 text-2xl font-black tracking-[-0.015em]'>
                  {a.title}
                </h3>
                <p
                  className={`max-w-[40ch] text-sm leading-[1.8] ${
                    a.dark ? 'text-white/70' : 'text-muted-foreground'
                  }`}
                >
                  {a.desc}
                </p>
                <div className='mt-6'>
                  <Icon
                    className={`size-5 ${a.dark ? 'text-background' : 'text-primary'}`}
                    strokeWidth={1.75}
                  />
                </div>
              </article>
            )
          })}
        </div>
      </div>
    </section>
  )
}
