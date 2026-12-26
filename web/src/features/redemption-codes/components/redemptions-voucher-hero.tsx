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
import { Plus } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { formatNumber, formatQuota } from '@/lib/format'
import { cn } from '@/lib/utils'

import { REDEMPTION_STATUS } from '../constants'
import { isRedemptionExpired } from '../lib'
import type { Redemption } from '../types'
import { useRedemptions } from './redemptions-provider'

const RATE_RULER = Array.from({ length: 33 }, (_, i) => i)

function getRateTickClass(tick: number, rateTick: number): string | undefined {
  if (tick === rateTick) return 'cur'
  if (tick % 8 === 0) return 'maj'
  return undefined
}

function maskVoucherCode(code: string): string {
  if (code.length <= 14) return code
  return `${code.slice(0, 8)}••••${code.slice(-4)}`
}

export interface RedemptionsVoucherHeroProps {
  redemptions: Redemption[]
  total: number
}

export function RedemptionsVoucherHero(props: RedemptionsVoucherHeroProps) {
  const { t } = useTranslation()
  const { setOpen, setCurrentRow } = useRedemptions()
  const [selectedIdx, setSelectedIdx] = useState(0)
  const voucherRef = useRef<HTMLDivElement | null>(null)

  const safeIdx =
    props.redemptions.length > 0
      ? Math.min(selectedIdx, props.redemptions.length - 1)
      : 0
  const activeVoucher = props.redemptions[safeIdx] ?? null

  const stats = useMemo(() => {
    let unused = 0
    let used = 0
    let unusedValue = 0
    let usedValue = 0
    for (const item of props.redemptions) {
      if (
        item.status === REDEMPTION_STATUS.ENABLED &&
        !isRedemptionExpired(item.expired_time, item.status)
      ) {
        unused += 1
        unusedValue += Number(item.quota) || 0
      } else if (item.status === REDEMPTION_STATUS.USED) {
        used += 1
        usedValue += Number(item.quota) || 0
      }
    }
    const totalPage = props.redemptions.length
    const rate = totalPage > 0 ? Math.round((used / totalPage) * 100) : 0
    return { unused, used, unusedValue, usedValue, rate }
  }, [props.redemptions])

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = voucherRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const x = (e.clientX - rect.left) / Math.max(1, rect.width)
    const y = (e.clientY - rect.top) / Math.max(1, rect.height)
    el.style.transform = `rotateX(${(0.5 - y) * 9}deg) rotateY(${(x - 0.5) * 11}deg)`
  }

  const handlePointerLeave = () => {
    if (voucherRef.current) voucherRef.current.style.transform = ''
  }

  const rateTick = Math.round((stats.rate / 100) * (RATE_RULER.length - 1))

  return (
    <div className='mb-4 grid gap-4 xl:grid-cols-[1.24fr_1fr] xl:items-stretch'>
      {/* Left: 3D-Tilt Perforated Gold & Obsidian Voucher Minting Press */}
      <div className='cd-panel-studio flex min-h-[322px] flex-col justify-between p-5'>
        <div className='relative z-5 flex items-center justify-between gap-2'>
          <div className='flex items-center gap-2'>
            <span className='cd-led' aria-hidden='true' />
            <span className='text-xs font-bold tracking-wide'>
              {t('Voucher Minting Press')}
            </span>
          </div>
          {props.redemptions.length > 1 && (
            <div className='flex items-center gap-1'>
              {props.redemptions.slice(0, 4).map((r, idx) => (
                <button
                  key={r.id}
                  type='button'
                  onClick={() => setSelectedIdx(idx)}
                  className={cn(
                    'h-6 cursor-pointer rounded-md border px-2 font-mono text-[10px] font-semibold transition-all',
                    idx === safeIdx
                      ? 'border-[#141413] bg-[#141413] text-white dark:border-[#ff4f1f] dark:bg-[#ff4f1f]'
                      : 'border-[var(--fx-hair2)] bg-[var(--fx-paper)] text-[var(--fx-mute)]'
                  )}
                >
                  #{r.id}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className='relative z-5 my-3 grid place-items-center [perspective:1000px]'>
          <div
            ref={voucherRef}
            onPointerMove={handlePointerMove}
            onPointerLeave={handlePointerLeave}
            className='cd-hw-voucher'
          >
            <div className='cd-vch-stripe'>
              <span>RELAY PREPAID VOUCHER</span>
              <span>#{activeVoucher?.id ?? 'NEW'}</span>
            </div>
            <div className='flex items-end justify-between gap-3 px-5 pt-4 pb-3'>
              <div className='min-w-0'>
                <div className='font-mono text-[9.5px] text-[#f4f1ea]/55 uppercase'>
                  FACE VALUE
                </div>
                <div className='mt-0.5 truncate font-mono text-[40px] leading-none font-bold text-[#ffd23f] tabular-nums'>
                  {activeVoucher
                    ? formatQuota(Number(activeVoucher.quota) || 0)
                    : '¥100'}
                </div>
              </div>
              <div className='text-right'>
                <span className='rounded-md bg-[#ff4f1f]/22 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#ff9c7d]'>
                  {activeVoucher?.expired_time ? t('Expiring') : t('Permanent')}
                </span>
                <div className='mt-1.5 max-w-[160px] truncate font-mono text-[10px] text-[#f4f1ea]/60'>
                  {activeVoucher?.name || t('Redemption Codes')}
                </div>
              </div>
            </div>
            <div className='px-5 pb-4'>
              <div className='flex items-center justify-between gap-2 rounded-lg border border-dashed border-[#ffd23f]/45 bg-white/8 px-3 py-2 font-mono text-xs tracking-wider'>
                <span className='truncate'>
                  {activeVoucher?.key
                    ? maskVoucherCode(activeVoucher.key)
                    : 'RELAY-2026-••••-XXXX'}
                </span>
                {activeVoucher?.key && (
                  <CopyButton
                    value={activeVoucher.key}
                    variant='default'
                    size='sm'
                    className='h-6 px-2 text-[10px]'
                  />
                )}
              </div>
            </div>
          </div>
        </div>

        <div className='relative z-5 flex flex-wrap items-center justify-between gap-2'>
          <span className='font-mono text-[11px] text-[var(--fx-mute)]'>
            {t('Total Codes')}: {formatNumber(props.total)} ·{' '}
            {t('Available Value')} {formatQuota(stats.unusedValue)}
          </span>
          <button
            type='button'
            onClick={() => {
              setCurrentRow(null)
              setOpen('create')
            }}
            className='inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-[#ff4f1f] px-3.5 font-mono text-xs font-bold text-white shadow-md transition-colors hover:bg-[#141413]'
          >
            <Plus className='size-3.5' aria-hidden='true' />
            <span>{t('Create Code')}</span>
          </button>
        </div>
      </div>

      {/* Right Column: Obsidian Used + Signal-Orange Unused + Plume Rate Gauge */}
      <div className='flex min-w-0 flex-col gap-4'>
        <div className='grid grid-cols-2 gap-4'>
          <div className='cd-obsidian flex flex-col justify-between p-4 sm:p-5'>
            <div className='flex items-center justify-between font-mono text-[9.5px] tracking-wider text-[#f4f1ea]/55 uppercase'>
              <span>{t('Used')}</span>
              <span className='text-[#5ee39a]'>{formatNumber(stats.used)}</span>
            </div>
            <div className='mt-3 truncate font-mono text-[32px] leading-none font-bold text-[#5ee39a] tabular-nums'>
              {formatQuota(stats.usedValue)}
            </div>
            <div className='mt-2 font-mono text-[10.5px] text-[#f4f1ea]/55'>
              {t('Redeemed on page')}
            </div>
          </div>

          <div className='cd-orange-block' data-wm='CPN'>
            <div className='flex items-center justify-between font-mono text-[9.5px] tracking-wider uppercase opacity-90'>
              <span>{t('Unused')}</span>
              <span className='rounded-full bg-black/22 px-2 py-0.5 text-[9.5px]'>
                STOCK
              </span>
            </div>
            <div className='mt-3 font-mono text-[38px] leading-none font-bold tabular-nums'>
              {formatNumber(stats.unused)}
            </div>
            <div className='mt-2 truncate font-mono text-[10.5px] opacity-90'>
              {formatQuota(stats.unusedValue)}
            </div>
          </div>
        </div>

        <div className='fxc-paper flex flex-1 flex-col justify-between p-4 sm:p-5'>
          <div className='flex items-start justify-between gap-2'>
            <div>
              <div className='text-sm font-bold'>{t('Redemption Rate')}</div>
              <div className='text-muted-foreground mt-0.5 text-xs'>
                {t('Activated share of current redemption codes')}
              </div>
            </div>
            <span className='font-mono text-2xl leading-none font-bold text-[#ff4f1f] tabular-nums'>
              {stats.rate}%
            </span>
          </div>

          <div className='my-3 flex h-3 overflow-hidden rounded-full bg-[var(--fx-rule)]'>
            <div
              className='h-full bg-[#141413] dark:bg-[#f4f1ea]'
              style={{ width: `${Math.max(4, stats.rate)}%` }}
            />
            <div
              className='h-full bg-[#ff4f1f]'
              style={{ width: `${Math.max(4, 100 - stats.rate)}%` }}
            />
          </div>

          <div>
            <div className='cd-ruler'>
              {RATE_RULER.map((tick) => (
                <span key={tick} className={getRateTickClass(tick, rateTick)} />
              ))}
            </div>
            <div className='text-muted-foreground mt-1 flex justify-between font-mono text-[9.5px]'>
              <span>0%</span>
              <span>
                {t('Used')} {stats.used} / {t('Unused')} {stats.unused}
              </span>
              <span>100%</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
