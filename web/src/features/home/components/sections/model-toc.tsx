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
import { Link } from '@tanstack/react-router'

import { getPricing } from '@/features/pricing/api'

interface ModelTocProps {
  className?: string
}

/** 倍率 → ¥/1M tokens（quota 500000 = $1，汇率写在前端展示层） */
const USD_TO_CNY = 7.2

function formatPrice(m: {
  quota_type: number
  model_ratio: number
  model_price?: number
}): { price: string; unit: string } {
  if (m.quota_type === 1) {
    // 按次计费：model_price 为每次调用的美元价格（如 $0.04/次）
    const dollars = m.model_price ?? 0
    return { price: `¥${(dollars * USD_TO_CNY).toFixed(2)}`, unit: ' /次' }
  }
  const dollars = (m.model_ratio * 500000) / 1_000_000
  return { price: `¥${(dollars * USD_TO_CNY).toFixed(2)}`, unit: ' /1M' }
}

export function ModelToc(_props: ModelTocProps) {
  const { data } = useQuery({
    queryKey: ['home-toc-pricing'],
    queryFn: getPricing,
    staleTime: 5 * 60 * 1000,
  })

  const models = (data?.data ?? []).slice(0, 8)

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

        {models.length > 0 ? (
          <div className='grid grid-cols-1 gap-x-14 md:grid-cols-2'>
            {models.map((m, i) => {
              const { price, unit } = formatPrice(m)
              const no = `M.${String(i + 1).padStart(2, '0')}`
              return (
                <div
                  key={m.model_name}
                  className={`group flex items-baseline gap-4 border-b border-white/15 px-1 py-5 transition-all duration-100 hover:bg-white/[0.06] hover:pl-3.5 ${
                    i < 2 ? 'border-t-2 border-t-background' : ''
                  }`}
                >
                  <span className='w-8 shrink-0 font-mono text-xs font-bold text-white/40'>
                    {no}
                  </span>
                  <span className='group-hover:text-primary font-display text-2xl font-black tracking-[-0.015em] transition-colors md:text-[26px]'>
                    {m.model_name}
                  </span>
                  <span
                    aria-hidden
                    className='mb-2 flex-1 border-b-[1.5px] border-dotted border-white/25'
                  />
                  <span className='shrink-0 font-mono text-sm font-bold'>
                    <em className='text-primary not-italic'>{price}</em>
                    <span className='text-white/55'>{unit}</span>
                  </span>
                </div>
              )
            })}
          </div>
        ) : (
          <div className='border-b border-t-2 border-t-background py-16 text-center'>
            <p className='font-display text-3xl font-black'>
              模型目录待运营配置
            </p>
            <p className='text-white/55 mt-3 font-mono text-xs tracking-[0.12em] uppercase'>
              NO MODELS PUBLISHED YET — VISIT PRICING PAGE
            </p>
          </div>
        )}
      </div>
    </section>
  )
}
