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
import { Link } from '@tanstack/react-router'

/* 封面目录页：热门模型价目（营销展示位，可按站点实际情况调整） */
const TOC_MODELS = [
  { no: 'M.01', name: 'GPT-5', price: '¥1.25', unit: ' /1M' },
  { no: 'M.05', name: 'DeepSeek-V3.2', price: '¥0.20', unit: ' /1M' },
  { no: 'M.02', name: 'Claude Sonnet 4.5', price: '¥2.10', unit: ' /1M' },
  { no: 'M.06', name: 'Qwen3-Max', price: '¥0.60', unit: ' /1M' },
  { no: 'M.03', name: 'Gemini 2.5 Pro', price: '¥0.90', unit: ' /1M' },
  { no: 'M.07', name: 'Kimi K2', price: '¥0.45', unit: ' /1M' },
  { no: 'M.04', name: 'Grok 4', price: '¥2.40', unit: ' /1M' },
  { no: 'M.08', name: 'Llama 4', price: 'FREE', unit: '' },
]

interface ModelTocProps {
  className?: string
}

export function ModelToc(_props: ModelTocProps) {
  return (
    <section className='relative z-10 bg-foreground text-background'>
      <div className='mx-auto max-w-6xl px-6 py-20 md:py-24'>
        {/* 小节头：mono 眉线 + 纸色规则线 + 完整目录入口 */}
        <div className='mb-9 grid grid-cols-[auto_1fr_auto] items-end gap-7'>
          <span className='font-mono text-[11px] font-bold tracking-[0.16em] uppercase'>
            <span className='text-primary'>§03</span> TABLE OF MODELS —
            模型目录
          </span>
          <div aria-hidden className='mb-2 border-t-2 border-background' />
          <Link
            to='/pricing'
            className='hover:text-primary font-mono text-[11px] font-bold tracking-[0.16em] uppercase transition-colors'
          >
            完整目录 →
          </Link>
        </div>

        <div className='grid grid-cols-1 gap-x-14 md:grid-cols-2'>
          {TOC_MODELS.map((m, i) => (
            <div
              key={m.no}
              className={`group flex items-baseline gap-4 border-b border-white/15 px-1 py-5 transition-all duration-100 hover:bg-white/[0.06] hover:pl-3.5 ${
                i < 2 ? 'border-t-2 border-t-background' : ''
              }`}
            >
              <span className='w-8 shrink-0 font-mono text-xs font-bold text-white/40'>
                {m.no}
              </span>
              <span className='group-hover:text-primary font-display text-2xl font-black tracking-[-0.015em] transition-colors md:text-[26px]'>
                {m.name}
              </span>
              <span
                aria-hidden
                className='mb-2 flex-1 border-b-[1.5px] border-dotted border-white/25'
              />
              <span className='shrink-0 font-mono text-sm font-bold'>
                <em className='text-primary not-italic'>{m.price}</em>
                <span className='text-white/55'>{m.unit}</span>
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
