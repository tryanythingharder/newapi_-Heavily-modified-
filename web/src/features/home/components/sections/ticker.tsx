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

import { getPricing } from '@/features/pricing/api'

const FALLBACK_ITEMS = [
  'MODEL PRICING — SEE PRICING PAGE',
  'TRANSPARENT RATIOS — LOGS TO THE MINUTE',
  'SECONDS-LEVEL FAILOVER — SLA 99.98%',
]

/** 倍率 → 每百万 token 人民币价（¥/1M）。基准：quota 500000 = $1。 */
const USD_TO_CNY = 7.2

function ratioToPrice(modelRatio: number): number {
  // quota: 500000 = $1 ⇒ $/1M = ratio * 500000 / 1e6
  const dollars = (modelRatio * 500000) / 1000000
  return dollars * USD_TO_CNY
}

function formatPrice(item: PricingTickerItem): string {
  if (item.quotaType === 1) {
    // 按次计费：model_price 为每次调用的美元价格（如 $0.04/次）
    const dollars = item.modelPrice ?? 0
    return `${item.name} ¥${(dollars * USD_TO_CNY).toFixed(2)}/次`
  }
  if (item.ratio != null) {
    const price = ratioToPrice(item.ratio)
    return `${item.name} ¥${price.toFixed(2)}/1M`
  }
  return item.name.toUpperCase()
}

type PricingTickerItem = {
  name: string
  ratio: number | null
  quotaType: number
  modelPrice?: number | null
}

interface TickerProps {
  className?: string
}

export function Ticker(_props: TickerProps) {
  const { data } = useQuery({
    queryKey: ['home-ticker-pricing'],
    queryFn: getPricing,
    staleTime: 5 * 60 * 1000,
  })

  const models = data?.data ?? []
  const items: string[] =
    models.length > 0
      ? models
          .slice(0, 12)
          .map((m) =>
            formatPrice({
              name: m.model_name,
              ratio: m.quota_type === 0 ? m.model_ratio : null,
              quotaType: m.quota_type,
              modelPrice: m.model_price,
            })
          )
      : FALLBACK_ITEMS

  /* 内容渲染两遍，配合 -50% 位移实现无缝循环 */
  const strip = [...items, ...items].map(
    (item, idx) => [item, idx < items.length ? 'a' : 'b'] as const
  )

  return (
    <div className='relative z-10 overflow-hidden border-y-2 border-foreground bg-card py-3.5'>
      <div className='magazine-marquee-track'>
        {strip.map(([item, copy]) => (
          <span key={`${copy}-${item}`} className='flex items-center'>
            <span className='font-mono text-xs font-bold tracking-[0.08em] whitespace-nowrap uppercase'>
              {item}
            </span>
            <span aria-hidden className='text-primary px-6 text-[10px]'>
              ✦
            </span>
          </span>
        ))}
      </div>
    </div>
  )
}
