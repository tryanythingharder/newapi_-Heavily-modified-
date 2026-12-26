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
import { Activity, BarChart3, Gift } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Skeleton } from '@/components/ui/skeleton'
import { formatNumber, formatQuota } from '@/lib/format'

import type { UserWalletData } from '../types'

interface WalletStatsCardProps {
  user: UserWalletData | null
  loading?: boolean
}

const GAUGE_TICKS = Array.from({ length: 31 }, (_, i) => i)

function getGaugeTickClass(tick: number, curTick: number): string | undefined {
  if (tick === curTick) return 'cur'
  if (tick % 10 === 0) return 'maj'
  return undefined
}

/* Braun live balance water-level gauge + Matte Obsidian telemetry card (all real account data). */
export function WalletStatsCard(props: WalletStatsCardProps) {
  const { t } = useTranslation()
  const remain = Math.max(0, Number(props.user?.quota ?? 0))
  const used = Math.max(0, Number(props.user?.used_quota ?? 0))
  const totalPool = remain + used
  const remainPct =
    totalPool > 0
      ? Math.min(96, Math.max(8, Math.round((remain / totalPool) * 100)))
      : 50
  const curTick = Math.round((remainPct / 100) * (GAUGE_TICKS.length - 1))

  return (
    <div className='grid gap-4 lg:grid-cols-[1.35fr_1fr] lg:items-stretch'>
      {/* Left: Braun Recessed Live Balance Water-Level Gauge */}
      <div className='fxc-paper flex flex-col justify-between gap-4 p-5'>
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <div>
            <div className='font-mono text-[10.5px] tracking-wider text-[var(--fx-mute)] uppercase'>
              {t('Current Balance')} · UID #{props.user?.id ?? '—'}
            </div>
            {props.loading ? (
              <Skeleton className='mt-2 h-11 w-44' />
            ) : (
              <div className='mt-1.5 flex flex-wrap items-baseline gap-3'>
                <strong className='font-mono text-[42px] leading-none font-bold tracking-tight tabular-nums'>
                  {formatQuota(remain)}
                </strong>
                <span className='font-mono text-xs font-semibold text-[#ff4f1f]'>
                  {t('Total Usage')} {formatQuota(used)}
                </span>
              </div>
            )}
          </div>
          {props.user?.group && (
            <span className='fxc-tag' data-tone='yellow'>
              {String(props.user.group)}
            </span>
          )}
        </div>

        <div className='rounded-[14px] bg-[var(--fx-stone)] p-3.5 shadow-[var(--fx-bevel-in)]'>
          <div className='h-3 w-full overflow-hidden rounded-full bg-[var(--fx-rule)]'>
            <div
              className='h-full rounded-full bg-gradient-to-r from-[#141413] via-[#141413] to-[#ff4f1f] transition-all duration-300 dark:from-[#f4f1ea] dark:to-[#ff4f1f]'
              style={{ width: `${remainPct}%` }}
            />
          </div>
          <div className='mt-3'>
            <div className='cd-ruler'>
              {GAUGE_TICKS.map((tick) => (
                <span key={tick} className={getGaugeTickClass(tick, curTick)} />
              ))}
            </div>
            <div className='text-muted-foreground mt-1 flex justify-between font-mono text-[9.5px]'>
              <span>
                {t('Remaining quota')} {remainPct}%
              </span>
              <span>¥1 = $1</span>
              <span>100%</span>
            </div>
          </div>
        </div>
      </div>

      {/* Right: Plume Matte Obsidian Account Summary */}
      <div className='cd-obsidian flex flex-col justify-between p-5'>
        <div className='flex items-center justify-between font-mono text-[10px] tracking-wider text-[#f4f1ea]/55 uppercase'>
          <span>ACCOUNT LEDGER</span>
          <span className='text-[#5ee39a]'>{t('Active')}</span>
        </div>

        <div className='mt-4 grid grid-cols-3 gap-3'>
          <div className='min-w-0'>
            <div className='flex items-center gap-1 font-mono text-[10px] text-[#f4f1ea]/55'>
              <BarChart3 className='size-3 shrink-0' aria-hidden='true' />
              <span className='truncate'>{t('Total Usage')}</span>
            </div>
            {props.loading ? (
              <Skeleton className='mt-2 h-7 w-20 bg-white/10' />
            ) : (
              <div className='mt-1.5 truncate font-mono text-2xl leading-none font-bold text-[#f4f1ea] tabular-nums'>
                {formatQuota(used)}
              </div>
            )}
          </div>

          <div className='min-w-0'>
            <div className='flex items-center gap-1 font-mono text-[10px] text-[#f4f1ea]/55'>
              <Activity className='size-3 shrink-0' aria-hidden='true' />
              <span className='truncate'>{t('API Requests')}</span>
            </div>
            {props.loading ? (
              <Skeleton className='mt-2 h-7 w-16 bg-white/10' />
            ) : (
              <div className='mt-1.5 truncate font-mono text-2xl leading-none font-bold text-[#f4f1ea] tabular-nums'>
                {formatNumber(props.user?.request_count ?? 0)}
              </div>
            )}
          </div>

          <div className='min-w-0'>
            <div className='flex items-center gap-1 font-mono text-[10px] text-[#f4f1ea]/55'>
              <Gift className='size-3 shrink-0' aria-hidden='true' />
              <span className='truncate'>{t('Total Earned')}</span>
            </div>
            {props.loading ? (
              <Skeleton className='mt-2 h-7 w-16 bg-white/10' />
            ) : (
              <div className='mt-1.5 truncate font-mono text-2xl leading-none font-bold text-[#5ee39a] tabular-nums'>
                {formatQuota(props.user?.aff_history_quota ?? 0)}
              </div>
            )}
          </div>
        </div>

        <div className='mt-4 border-t border-white/10 pt-3 font-mono text-[11px] text-[#f4f1ea]/65'>
          {t('Total consumed quota')} · {t('Referral rewards to date')}
        </div>
      </div>
    </div>
  )
}
