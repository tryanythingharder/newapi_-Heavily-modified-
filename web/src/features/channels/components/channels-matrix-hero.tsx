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
import { Plus, RefreshCw } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  ADMIN_PERMISSION_ACTIONS,
  ADMIN_PERMISSION_RESOURCES,
  hasPermission,
} from '@/lib/admin-permissions'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

import { CHANNEL_STATUS } from '../constants'
import { getChannelTypeLabel } from '../lib'
import type { Channel } from '../types'
import { useChannels } from './channels-provider'

const MATRIX_RULER = Array.from({ length: 33 }, (_, i) => i)

function getMatrixTickClass(
  tick: number,
  activeTick: number
): string | undefined {
  if (tick === activeTick) return 'cur'
  if (tick % 8 === 0) return 'maj'
  return undefined
}

export interface ChannelsMatrixHeroProps {
  channels: Channel[]
  totalCount: number
  isFetching: boolean
  onRefresh: () => void
}

export function ChannelsMatrixHero(props: ChannelsMatrixHeroProps) {
  const { t } = useTranslation()
  const { setOpen, setCurrentRow } = useChannels()
  const currentUser = useAuthStore((s) => s.auth.user)
  const canEditSensitive = hasPermission(
    currentUser,
    ADMIN_PERMISSION_RESOURCES.CHANNEL,
    ADMIN_PERMISSION_ACTIONS.SENSITIVE_WRITE
  )
  const [hoveredIdx, setHoveredIdx] = useState(0)
  const [onlyIssues, setOnlyIssues] = useState(false)
  const [hoveredProto, setHoveredProto] = useState<string | null>(null)

  const stats = useMemo(() => {
    let enabled = 0
    let disabled = 0
    let latSum = 0
    let latCount = 0
    const protoMap = new Map<
      string,
      { sum: number; count: number; total: number }
    >()

    for (const ch of props.channels) {
      if (ch.status === CHANNEL_STATUS.ENABLED) enabled += 1
      else disabled += 1
      if (typeof ch.response_time === 'number' && ch.response_time > 0) {
        latSum += ch.response_time
        latCount += 1
      }
      const label = getChannelTypeLabel(ch.type) || `Type ${ch.type}`
      const cur = protoMap.get(label) ?? { sum: 0, count: 0, total: 0 }
      cur.total += 1
      if (typeof ch.response_time === 'number' && ch.response_time > 0) {
        cur.sum += ch.response_time
        cur.count += 1
      }
      protoMap.set(label, cur)
    }

    const avgLatency = latCount > 0 ? Math.round(latSum / latCount) : 0
    const protocols = [...protoMap.entries()]
      .map(([name, info]) => ({
        name,
        avgMs: info.count > 0 ? Math.round(info.sum / info.count) : 0,
        total: info.total,
      }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 5)

    let maxProtoMs = 0
    for (const p of protocols) {
      if (p.avgMs > maxProtoMs) maxProtoMs = p.avgMs
    }

    return {
      enabled,
      disabled,
      avgLatency,
      providerCount: protoMap.size,
      protocols,
      maxProtoMs,
    }
  }, [props.channels])

  const visibleChannels = useMemo(() => {
    const sliced = props.channels.slice(0, 20)
    if (!onlyIssues) return sliced
    return sliced.filter(
      (ch) =>
        ch.status !== CHANNEL_STATUS.ENABLED || (ch.response_time ?? 0) > 600
    )
  }, [props.channels, onlyIssues])

  const safeHover =
    visibleChannels.length > 0
      ? Math.min(hoveredIdx, visibleChannels.length - 1)
      : 0
  const activeChannel = visibleChannels[safeHover] ?? null
  const activeTick =
    visibleChannels.length > 1
      ? Math.round((safeHover / (visibleChannels.length - 1)) * 32)
      : 16

  let activeStatusLabel = t('Enabled')
  if (activeChannel) {
    if (activeChannel.status !== CHANNEL_STATUS.ENABLED) {
      activeStatusLabel = t('Disabled')
    } else if (activeChannel.response_time) {
      activeStatusLabel = `${activeChannel.response_time}ms · OK`
    }
  }

  return (
    <div className='mb-4 grid gap-4 xl:grid-cols-[1.36fr_1fr] xl:items-stretch'>
      {/* Left: Plume Matte Obsidian Live Channel Health Matrix */}
      <div className='cd-obsidian flex flex-col justify-between p-5'>
        <div>
          <div className='flex flex-wrap items-start justify-between gap-2'>
            <div>
              <div className='text-sm font-bold text-[#f4f1ea]'>
                {t('Channel Health Matrix')}
              </div>
              <div className='mt-0.5 text-xs text-[#f4f1ea]/55'>
                {t('Hover any node LED to inspect real channel telemetry')}
              </div>
            </div>
            <div className='flex items-center gap-2'>
              <button
                type='button'
                onClick={() => setOnlyIssues((v) => !v)}
                aria-pressed={onlyIssues}
                className={cn(
                  'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 font-mono text-[11px] font-semibold transition-colors',
                  onlyIssues
                    ? 'border-[#ff4f1f] bg-[#ff4f1f]/20 text-[#ff9c7d]'
                    : 'border-white/15 bg-white/6 text-[#f4f1ea]/75 hover:bg-white/12'
                )}
              >
                <span>{t('Issues Only')}</span>
                <span className='rounded bg-black/30 px-1.5 py-0.5 text-[10px]'>
                  {stats.disabled}
                </span>
              </button>
              <button
                type='button'
                onClick={props.onRefresh}
                className='inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-[#ff4f1f] px-3 font-mono text-[11px] font-semibold text-white shadow-md transition-colors hover:bg-white hover:text-[#0a0a0a]'
              >
                <RefreshCw
                  className={cn('size-3.5', props.isFetching && 'animate-spin')}
                  aria-hidden='true'
                />
                <span>{t('Refresh')}</span>
              </button>
            </div>
          </div>

          <div className='mt-3.5 grid grid-cols-4 gap-2.5'>
            <div>
              <span className='block font-mono text-[9.5px] text-[#f4f1ea]/50 uppercase'>
                {t('Enabled')}
              </span>
              <strong className='mt-0.5 block font-mono text-[30px] leading-none text-[#f4f1ea] tabular-nums'>
                {formatNumber(stats.enabled)}
                <small className='ml-0.5 text-sm text-[#f4f1ea]/45'>
                  /{formatNumber(props.totalCount)}
                </small>
              </strong>
            </div>
            <div>
              <span className='block font-mono text-[9.5px] text-[#f4f1ea]/50 uppercase'>
                {t('Avg Response Time')}
              </span>
              <strong className='mt-0.5 block font-mono text-[30px] leading-none text-[#f4f1ea] tabular-nums'>
                {stats.avgLatency > 0 ? stats.avgLatency : '—'}
                {stats.avgLatency > 0 && (
                  <small className='ml-0.5 text-sm text-[#f4f1ea]/45'>ms</small>
                )}
              </strong>
            </div>
            <div>
              <span className='block font-mono text-[9.5px] text-[#f4f1ea]/50 uppercase'>
                {t('Disabled')}
              </span>
              <strong className='mt-0.5 block font-mono text-[30px] leading-none text-[#ff4f1f] tabular-nums'>
                {formatNumber(stats.disabled)}
              </strong>
            </div>
            <div>
              <span className='block font-mono text-[9.5px] text-[#f4f1ea]/50 uppercase'>
                PROVIDERS
              </span>
              <strong className='mt-0.5 block font-mono text-[30px] leading-none text-[#5ee39a] tabular-nums'>
                {formatNumber(stats.providerCount)}
              </strong>
            </div>
          </div>

          {/* Interactive Real Channel LED Matrix */}
          <div className='cd-ch-matrix mt-4'>
            {visibleChannels.map((ch, idx) => {
              const isOff = ch.status !== CHANNEL_STATUS.ENABLED
              const isSlow = !isOff && (ch.response_time ?? 0) > 600
              return (
                <button
                  key={ch.id}
                  type='button'
                  onClick={() => setHoveredIdx(idx)}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onFocus={() => setHoveredIdx(idx)}
                  className={cn(
                    'cd-ch-tile',
                    isOff && 'is-off',
                    isSlow && 'is-slow',
                    idx === safeHover && 'is-hi'
                  )}
                >
                  <i aria-hidden='true' />
                  <span>#{String(ch.id).padStart(2, '0')}</span>
                </button>
              )
            })}
            {visibleChannels.length === 0 && (
              <div className='col-span-full rounded-xl border border-dashed border-white/12 py-3 text-center font-mono text-xs text-[#5ee39a]'>
                {t('All channels on this page are healthy')}
              </div>
            )}
          </div>

          {activeChannel && (
            <div className='mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/6 px-3 py-2 font-mono text-[11px] text-[#f4f1ea]/85'>
              <span className='truncate'>
                #{activeChannel.id} · {activeChannel.name} ·{' '}
                {activeChannel.group || 'default'} · P
                {activeChannel.priority ?? 0} / W{activeChannel.weight ?? 0}
              </span>
              <span
                className={cn(
                  activeChannel.status !== CHANNEL_STATUS.ENABLED
                    ? 'text-[#ff4f1f]'
                    : 'text-[#5ee39a]'
                )}
              >
                {activeStatusLabel}
              </span>
            </div>
          )}
        </div>

        <div className='mt-3'>
          <div className='cd-ruler'>
            {MATRIX_RULER.map((tick) => (
              <span
                key={tick}
                className={getMatrixTickClass(tick, activeTick)}
              />
            ))}
          </div>
          <div className='mt-1 flex justify-between font-mono text-[9.5px] text-[#f4f1ea]/50'>
            <span>CH-01</span>
            <span>
              {t('Total Channels')}: {formatNumber(props.totalCount)}
            </span>
            <span>
              CH-{String(Math.max(1, props.channels.length)).padStart(2, '0')}
            </span>
          </div>
        </div>
      </div>

      {/* Right Column: Signal-Orange Upstream Pool + CoreDrill Protocol Latency Pillars */}
      <div className='flex min-w-0 flex-col gap-4'>
        <div className='cd-orange-block' data-wm='CH'>
          <div>
            <div className='flex items-center justify-between gap-2 font-mono text-[10px] tracking-wider uppercase opacity-90'>
              <span>UPSTREAM POOL</span>
              <span className='rounded-full bg-black/22 px-2 py-0.5 text-[10px]'>
                {stats.providerCount} PROVIDERS
              </span>
            </div>
            <div className='mt-2.5 font-mono text-[44px] leading-none font-bold tabular-nums'>
              {formatNumber(props.totalCount)}
            </div>
            <div className='mt-1.5 font-mono text-[11px] opacity-90'>
              {t('Enabled')} {formatNumber(stats.enabled)} · {t('Disabled')}{' '}
              {formatNumber(stats.disabled)}
            </div>
          </div>

          <div className='mt-3 flex items-center justify-between border-t border-white/25 pt-2.5'>
            <button
              type='button'
              disabled={!canEditSensitive}
              title={
                canEditSensitive
                  ? undefined
                  : t('No permission to perform this action')
              }
              onClick={() => {
                if (!canEditSensitive) return
                setCurrentRow(null)
                setOpen('create-channel')
              }}
              className='inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-bold text-[#0a0a0a] shadow-sm transition-colors hover:bg-[#141413] hover:text-white disabled:cursor-not-allowed disabled:opacity-55'
            >
              <Plus className='size-3.5' aria-hidden='true' />
              <span>{t('Create Channel')}</span>
            </button>
            <span
              className='font-mono text-2xl leading-none'
              aria-hidden='true'
            >
              ↗
            </span>
          </div>
        </div>

        <div className='fxc-paper flex flex-1 flex-col justify-between p-4 sm:p-5'>
          <div className='flex items-start justify-between gap-2'>
            <div>
              <div className='text-sm font-bold'>
                {t('Protocol Latency Comparison')}
              </div>
              <div className='text-muted-foreground mt-0.5 text-xs'>
                {hoveredProto ??
                  t('Average response latency by channel protocol')}
              </div>
            </div>
            <span className='fxc-tag' data-tone='mint'>
              {stats.avgLatency > 0 ? `${stats.avgLatency}ms` : 'LIVE'}
            </span>
          </div>

          <div
            className='mt-3 grid h-[112px] items-end gap-3'
            style={{
              gridTemplateColumns: `repeat(${Math.max(2, Math.min(5, stats.protocols.length || 3))}, minmax(0, 1fr))`,
            }}
          >
            {stats.protocols.map((proto, idx) => {
              const pct =
                stats.maxProtoMs > 0 && proto.avgMs > 0
                  ? Math.max(
                      18,
                      Math.round((proto.avgMs / stats.maxProtoMs) * 86)
                    )
                  : 22
              return (
                <div
                  key={proto.name}
                  className={cn(
                    'cd-pil',
                    idx === 0 && 'is-hi',
                    idx === 2 && 'is-blue'
                  )}
                  onMouseEnter={() =>
                    setHoveredProto(
                      `${proto.name} · ${proto.total} ch · ${proto.avgMs > 0 ? `${proto.avgMs}ms` : '—'}`
                    )
                  }
                  onMouseLeave={() => setHoveredProto(null)}
                >
                  <span className='cd-pil-v'>
                    {proto.avgMs > 0 ? `${proto.avgMs}ms` : `${proto.total}ch`}
                  </span>
                  <div className='cd-pil-bar' style={{ height: `${pct}%` }} />
                  <span className='cd-pil-x max-w-full truncate'>
                    {proto.name}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
