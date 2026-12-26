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
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { formatNumber, formatQuota } from '@/lib/format'
import { cn } from '@/lib/utils'

import { USER_STATUS, isUserDeleted } from '../constants'
import type { User } from '../types'
import { useUsers } from './users-provider'

type TenantMetric = 'quota' | 'used' | 'requests'
const DIST_COLORS = ['#f4f1ea', '#ff4f1f', '#ffd23f', '#5ee39a'] as const
const DIST_RULER = Array.from({ length: 25 }, (_, i) => i)

function getDistTickClass(tick: number): string | undefined {
  if (tick === 16) return 'cur'
  if (tick % 6 === 0) return 'maj'
  return undefined
}

export interface UsersTelemetryHeroProps {
  users: User[]
  total: number
  groupCount: number
}

export function UsersTelemetryHero(props: UsersTelemetryHeroProps) {
  const { t } = useTranslation()
  const { setOpen, setCurrentRow } = useUsers()
  const [metric, setMetric] = useState<TenantMetric>('quota')
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)

  const stats = useMemo(() => {
    let activeCount = 0
    let balancePool = 0
    let totalUsed = 0
    const groupCounts = new Map<string, number>()

    for (const u of props.users) {
      if (!isUserDeleted(u) && u.status !== USER_STATUS.DISABLED) {
        activeCount += 1
      }
      balancePool += Number(u.quota) || 0
      totalUsed += Number(u.used_quota) || 0
      const g = u.group || 'default'
      groupCounts.set(g, (groupCounts.get(g) ?? 0) + 1)
    }

    const groups = [...groupCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([name, count]) => ({
        name,
        count,
        pct:
          props.users.length > 0
            ? Math.round((count / props.users.length) * 100)
            : 0,
      }))

    const topUsers = props.users.slice(0, 7)
    let maxVal = 0
    for (const u of topUsers) {
      let v = Number(u.quota) || 0
      if (metric === 'used') v = Number(u.used_quota) || 0
      else if (metric === 'requests') v = Number(u.request_count) || 0
      if (v > maxVal) maxVal = v
    }

    return { activeCount, balancePool, totalUsed, groups, topUsers, maxVal }
  }, [metric, props.users])

  const hoveredUser = hoverIdx !== null ? stats.topUsers[hoverIdx] : null

  let headlineVal = formatQuota(stats.balancePool)
  let headlineDesc = `${t('Total Users')} ${formatNumber(props.total)} · ${t('Active')} ${formatNumber(stats.activeCount)}`
  if (hoveredUser) {
    if (metric === 'used') {
      headlineVal = formatQuota(Number(hoveredUser.used_quota) || 0)
    } else if (metric === 'requests') {
      headlineVal = formatNumber(Number(hoveredUser.request_count) || 0)
    } else {
      headlineVal = formatQuota(Number(hoveredUser.quota) || 0)
    }
    headlineDesc = `${hoveredUser.username} · ${hoveredUser.group || 'default'}`
  } else if (metric === 'used') {
    headlineVal = formatQuota(stats.totalUsed)
  }

  return (
    <div className='mb-4 grid gap-4 xl:grid-cols-[1.32fr_1fr] xl:items-stretch'>
      {/* Left: CoreDrill Tenant Quota Pool Pillars */}
      <div className='fxc-paper flex flex-col justify-between gap-4 p-5'>
        <div className='flex flex-wrap items-start justify-between gap-2'>
          <div>
            <div className='text-sm font-bold'>
              {t('Tenant Quota & Usage Distribution')}
            </div>
            <div className='text-muted-foreground mt-0.5 text-xs'>
              {headlineDesc}
            </div>
          </div>
          <div className='inline-flex rounded-[10px] border border-[var(--fx-rule)] bg-[var(--fx-stone)] p-0.5 shadow-[var(--fx-bevel-in)]'>
            <button
              type='button'
              onClick={() => setMetric('quota')}
              className={cn(
                'cursor-pointer rounded-[7px] px-2.5 py-1 font-mono text-[11px] font-semibold transition-all',
                metric === 'quota'
                  ? 'bg-[var(--fx-paper)] text-[var(--fx-ink)] shadow-xs'
                  : 'text-[var(--fx-mute)]'
              )}
            >
              {t('Balance')}
            </button>
            <button
              type='button'
              onClick={() => setMetric('used')}
              className={cn(
                'cursor-pointer rounded-[7px] px-2.5 py-1 font-mono text-[11px] font-semibold transition-all',
                metric === 'used'
                  ? 'bg-[var(--fx-paper)] text-[var(--fx-ink)] shadow-xs'
                  : 'text-[var(--fx-mute)]'
              )}
            >
              {t('Used')}
            </button>
            <button
              type='button'
              onClick={() => setMetric('requests')}
              className={cn(
                'cursor-pointer rounded-[7px] px-2.5 py-1 font-mono text-[11px] font-semibold transition-all',
                metric === 'requests'
                  ? 'bg-[var(--fx-paper)] text-[var(--fx-ink)] shadow-xs'
                  : 'text-[var(--fx-mute)]'
              )}
            >
              {t('Requests')}
            </button>
          </div>
        </div>

        <div className='grid items-end gap-4 md:grid-cols-[minmax(196px,auto)_minmax(0,1fr)]'>
          <div className='min-w-0'>
            <div className='font-mono text-[34px] leading-none font-bold tracking-tight whitespace-nowrap tabular-nums'>
              {headlineVal}
            </div>
            <div className='mt-2.5 flex flex-wrap gap-1.5'>
              <span className='fxc-tag' data-tone='mint'>
                {t('Page Balance Pool')} {formatQuota(stats.balancePool)}
              </span>
              <span className='fxc-tag'>
                {t('User Groups')} {formatNumber(props.groupCount)}
              </span>
            </div>
          </div>

          <div className='cd-pillars h-[142px]'>
            {stats.topUsers.map((u, idx) => {
              let v = Number(u.quota) || 0
              if (metric === 'used') v = Number(u.used_quota) || 0
              else if (metric === 'requests') v = Number(u.request_count) || 0
              const pct =
                stats.maxVal > 0
                  ? Math.max(14, Math.round((v / stats.maxVal) * 86))
                  : 16
              const label =
                metric === 'requests' ? formatNumber(v) : formatQuota(v)
              return (
                <div
                  key={u.id}
                  className={cn(
                    'cd-pil',
                    idx === 0 && 'is-hi',
                    idx === 1 && 'is-blue'
                  )}
                  onMouseEnter={() => setHoverIdx(idx)}
                  onMouseLeave={() => setHoverIdx(null)}
                >
                  <span className='cd-pil-v'>{label}</span>
                  <div className='cd-pil-bar' style={{ height: `${pct}%` }} />
                  <span className='cd-pil-x max-w-full truncate'>
                    {u.username}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {/* Right Column: Signal-Orange Tenant Registry + Obsidian Group Distribution */}
      <div className='flex min-w-0 flex-col gap-4'>
        <div className='cd-orange-block' data-wm='USR'>
          <div>
            <div className='flex items-center justify-between gap-2 font-mono text-[10px] tracking-wider uppercase opacity-90'>
              <span>TENANT REGISTRY</span>
              <span className='rounded-full bg-black/22 px-2 py-0.5 text-[10px]'>
                {t('Active')} {formatNumber(stats.activeCount)}
              </span>
            </div>
            <div className='mt-2.5 font-mono text-[44px] leading-none font-bold tabular-nums'>
              {formatNumber(props.total)}
            </div>
            <div className='mt-1.5 font-mono text-[11px] opacity-90'>
              {t('Page Balance Pool')}: {formatQuota(stats.balancePool)}
            </div>
          </div>

          <div className='mt-3 flex items-center justify-between border-t border-white/25 pt-2.5'>
            <button
              type='button'
              onClick={() => {
                setCurrentRow(null)
                setOpen('create')
              }}
              className='inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-bold text-[#0a0a0a] shadow-sm transition-colors hover:bg-[#141413] hover:text-white'
            >
              <Plus className='size-3.5' aria-hidden='true' />
              <span>{t('Add User')}</span>
            </button>
            <span
              className='font-mono text-2xl leading-none'
              aria-hidden='true'
            >
              ↗
            </span>
          </div>
        </div>

        <div className='cd-obsidian flex flex-1 flex-col justify-between p-4 sm:p-5'>
          <div className='flex items-center justify-between font-mono text-[10px] tracking-wider text-[#f4f1ea]/55 uppercase'>
            <span>GROUP DISTRIBUTION</span>
            <span>{stats.groups.length} GROUPS</span>
          </div>

          <div className='my-3 flex h-3 overflow-hidden rounded-full bg-white/10'>
            {stats.groups.map((g, idx) => (
              <span
                key={g.name}
                style={{
                  width: `${Math.max(6, g.pct)}%`,
                  backgroundColor: DIST_COLORS[idx % DIST_COLORS.length],
                }}
              />
            ))}
          </div>

          <div className='grid grid-cols-2 gap-x-3 gap-y-1.5 font-mono text-[10.5px] text-[#f4f1ea]/80'>
            {stats.groups.map((g, idx) => (
              <div
                key={g.name}
                className='flex items-center justify-between gap-2'
              >
                <span className='flex min-w-0 items-center gap-1.5 truncate'>
                  <i
                    className='size-2 shrink-0 rounded-[2px]'
                    style={{
                      backgroundColor: DIST_COLORS[idx % DIST_COLORS.length],
                    }}
                    aria-hidden='true'
                  />
                  <span className='truncate'>{g.name}</span>
                </span>
                <strong className='shrink-0'>{g.pct}%</strong>
              </div>
            ))}
          </div>

          <div className='mt-3'>
            <div className='cd-ruler'>
              {DIST_RULER.map((tick) => (
                <span key={tick} className={getDistTickClass(tick)} />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
