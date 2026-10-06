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

/* 封面跑马灯：模型价格目录（营销展示位，可按站点实际情况调整） */
const TICKER_ITEMS = [
  'GPT-5 ¥1.25/1M',
  'CLAUDE SONNET 4.5 ¥2.10/1M',
  'GEMINI 2.5 PRO ¥0.90/1M',
  'DEEPSEEK-V3.2 ¥0.20/1M',
  'QWEN3-MAX ¥0.60/1M',
  'KIMI K2 ¥0.45/1M',
  'GROK 4 ¥2.40/1M',
  'LLAMA 4 FREE',
]

interface TickerProps {
  className?: string
}

export function Ticker(_props: TickerProps) {
  /* 内容渲染两遍，配合 -50% 位移实现无缝循环 */
  const strip = [...TICKER_ITEMS, ...TICKER_ITEMS].map(
    (item, idx) =>
      [item, idx < TICKER_ITEMS.length ? 'a' : 'b'] as const
  )

  return (
    <div className='relative z-10 overflow-hidden border-y-2 border-foreground bg-card py-3.5'>
      <div className='magazine-marquee-track'>
        {strip.map(([item, copy]) => (
          <span key={`${copy}-${item}`} className='flex items-center'>
            <span className='font-mono text-xs font-bold tracking-[0.08em] whitespace-nowrap'>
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
