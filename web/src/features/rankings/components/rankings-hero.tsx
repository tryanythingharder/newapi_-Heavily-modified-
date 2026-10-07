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
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

import type { RankingPeriod } from '../types'

const PERIODS: { id: RankingPeriod; labelKey: string }[] = [
  { id: 'today', labelKey: 'Today' },
  { id: 'week', labelKey: 'Week' },
  { id: 'month', labelKey: 'Month' },
  { id: 'year', labelKey: 'Year' },
]

type RankingsHeroProps = {
  period: RankingPeriod
  onPeriodChange: (period: RankingPeriod) => void
}

/**
 * Hero strip for the rankings page. Intentionally minimal — title +
 * subtitle + period tabs only.
 */
export function RankingsHero(props: RankingsHeroProps) {
  const { t } = useTranslation()

  return (
    <section className='mg-page space-y-5'>
      <div className='mg-page-head'>
        <div>
          <span className='mg-eyebrow'>
            <span className='mg-idx'>05</span>RANKINGS — 排行榜
          </span>
          <h1 className='mg-title'>
            {t('Model heat ranking')}
            <span className='mg-dot'>。</span>
          </h1>
          <p className='mg-sub'>
            {t(
              'Discover the most-used models and rising vendors on the platform, updated from live usage data.'
            )}
          </p>
        </div>
        <div className='mg-actions'>
          {/* 时间范围切换（真实筛选，与使用日志同源） */}
          <div
            role='tablist'
            aria-label={t('Period')}
            className='flex items-center gap-2'
          >
            {PERIODS.map((p) => {
              const isActive = props.period === p.id
              return (
                <button
                  key={p.id}
                  role='tab'
                  type='button'
                  aria-selected={isActive}
                  onClick={() => props.onPeriodChange(p.id)}
                  className={cn(
                    'focus-visible:ring-ring/40 rounded-none border-[1.5px] px-3.5 py-1.5 font-mono text-xs font-bold tracking-wide uppercase transition-colors focus-visible:ring-2 focus-visible:outline-none',
                    isActive
                      ? 'border-primary bg-primary text-white'
                      : 'border-foreground text-foreground hover:bg-foreground hover:text-background'
                  )}
                >
                  {t(p.labelKey)}
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </section>
  )
}
