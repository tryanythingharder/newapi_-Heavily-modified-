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
import { ArrowRight, Flame, ShieldCheck, TrendingDown } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { Button } from '@/components/ui/button'
import { getUserQuotaDates } from '@/features/dashboard/api'
import { useApiInfo } from '@/features/dashboard/hooks/use-status-data'
import type { QuotaDataItem } from '@/features/dashboard/types'
import { formatNumber, formatQuota } from '@/lib/format'
import { requireServerSuccess } from '@/lib/server-error-message'
import { computeTimeRange } from '@/lib/time'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

import { RelayRouterStage } from './relay-router-stage'

const PILLAR_BUCKETS = 7

type PillarMetric = 'usage' | 'requests'
type QuickSdkId = 'claude' | 'openai' | 'codex' | 'curl'

interface PillarPoint {
  label: string
  usage: number
  requests: number
}

function getBucketIndex(
  timestamp: number,
  start: number,
  end: number,
  bucketCount: number
): number {
  if (end <= start) return 0
  const ratio = (timestamp - start) / (end - start)
  return Math.min(bucketCount - 1, Math.max(0, Math.floor(ratio * bucketCount)))
}

function buildPillarBuckets(
  data: QuotaDataItem[],
  start: number,
  end: number
): PillarPoint[] {
  const step = Math.max(1, (end - start) / PILLAR_BUCKETS)
  const buckets: PillarPoint[] = Array.from(
    { length: PILLAR_BUCKETS },
    (_, i) => {
      const ts = start + step * i
      const d = new Date(ts * 1000)
      const label =
        i === PILLAR_BUCKETS - 1
          ? 'NOW'
          : `${String(d.getHours()).padStart(2, '0')}h`
      return { label, usage: 0, requests: 0 }
    }
  )

  for (const item of data) {
    const timestamp = Number(item.created_at) || start
    const idx = getBucketIndex(timestamp, start, end, PILLAR_BUCKETS)
    buckets[idx].usage += Number(item.quota) || 0
    buckets[idx].requests += Number(item.count) || 0
  }

  return buckets
}

function getRunwayDays(
  remainQuota: number,
  recentUsage: number
): number | null {
  if (remainQuota <= 0 || recentUsage <= 0) return null
  const days = remainQuota / recentUsage
  if (!Number.isFinite(days)) return null
  return days
}

type HealthLevel = 'healthy' | 'caution' | 'critical'

function getHealthLevel(remainQuota: number, recentUsage: number): HealthLevel {
  if (remainQuota <= 0) return 'critical'
  const days = getRunwayDays(remainQuota, recentUsage)
  if (days !== null && days < 3) return 'caution'
  return 'healthy'
}

const HEALTH_DOT: Record<HealthLevel, string> = {
  healthy: 'bg-[#5ee39a]',
  caution: 'bg-[#ffd23f]',
  critical: 'bg-red-300',
}

const QUICK_SDK_TILES: readonly {
  id: QuickSdkId
  label: string
  dotIds: readonly string[]
}[] = [
  { id: 'claude', label: 'CLAUDE CODE', dotIds: ['c1', 'c2', 'c3', 'c4'] },
  { id: 'openai', label: 'OPENAI SDK', dotIds: ['o1', 'o2', 'o3'] },
  { id: 'codex', label: 'CODEX CLI', dotIds: ['x1', 'x2'] },
  { id: 'curl', label: 'CURL TEST', dotIds: ['u1', 'u2', 'u3', 'u4', 'u5'] },
]

function resolveBaseOrigin(apiInfoUrl?: string): string {
  const trimmed = apiInfoUrl?.trim()
  if (trimmed) {
    return trimmed
      .replace(/\/+$/, '')
      .replace(/\/v1\/chat\/completions$/, '')
      .replace(/\/v1$/, '')
  }
  if (typeof window !== 'undefined' && window.location.origin) {
    return window.location.origin
  }
  return 'https://api.example.com'
}

function buildQuickSdkCommand(sdk: QuickSdkId, origin: string): string {
  if (sdk === 'claude') return `ANTHROPIC_BASE_URL=${origin}`
  if (sdk === 'openai') return `OPENAI_BASE_URL=${origin}/v1`
  if (sdk === 'codex') return `base_url = "${origin}/v1"`
  return `curl ${origin}/v1/models -H "Authorization: Bearer sk-..."`
}

export function SummaryCards() {
  const { t } = useTranslation()
  const user = useAuthStore((state) => state.auth.user)
  const { items: apiInfoItems } = useApiInfo()

  const [pillarMetric, setPillarMetric] = useState<PillarMetric>('usage')
  const [hoveredPillar, setHoveredPillar] = useState<number | null>(null)
  const [activeSdk, setActiveSdk] = useState<QuickSdkId>('claude')
  const [lowBalanceDismissed, setLowBalanceDismissed] = useState(false)

  const summaryTimeRange = useMemo(() => computeTimeRange(1), [])
  const remainQuota = Number(user?.quota ?? 0)
  const usedQuota = Number(user?.used_quota ?? 0)
  const requestCount = Number(user?.request_count ?? 0)

  const usageTrendQuery = useQuery({
    queryKey: [
      'dashboard',
      'overview',
      'summary-sparklines',
      summaryTimeRange.start_timestamp,
      summaryTimeRange.end_timestamp,
    ],
    queryFn: async () =>
      requireServerSuccess(
        await getUserQuotaDates({
          start_timestamp: summaryTimeRange.start_timestamp,
          end_timestamp: summaryTimeRange.end_timestamp,
          default_time: 'hour',
        })
      ),
    staleTime: 60 * 1000,
  })

  const rawTrend = useMemo(
    () => usageTrendQuery.data?.data ?? [],
    [usageTrendQuery.data?.data]
  )

  const pillars = useMemo(
    () =>
      buildPillarBuckets(
        rawTrend,
        summaryTimeRange.start_timestamp,
        summaryTimeRange.end_timestamp
      ),
    [rawTrend, summaryTimeRange.end_timestamp, summaryTimeRange.start_timestamp]
  )

  const recentUsage = useMemo(
    () =>
      rawTrend.reduce((total, item) => total + (Number(item.quota) || 0), 0),
    [rawTrend]
  )

  const recentRequests = useMemo(
    () =>
      rawTrend.reduce((total, item) => total + (Number(item.count) || 0), 0),
    [rawTrend]
  )

  const healthLevel = getHealthLevel(remainQuota, recentUsage)
  const runwayDays = getRunwayDays(remainQuota, recentUsage)
  const todayUsageDisplay = formatQuota(recentUsage)

  let runwayDisplay: string
  if (runwayDays !== null) {
    if (runwayDays < 1) {
      runwayDisplay = t('Less than 1 day left')
    } else if (runwayDays > 999) {
      runwayDisplay = `999+ ${t('days')}`
    } else {
      runwayDisplay = `~${formatNumber(Math.floor(runwayDays))} ${t('days')}`
    }
  } else if (remainQuota <= 0) {
    runwayDisplay = t('Balance depleted')
  } else {
    runwayDisplay = t('No recent usage')
  }

  const maxPillarValue = useMemo(() => {
    let maxVal = 0
    for (const p of pillars) {
      const v = pillarMetric === 'usage' ? p.usage : p.requests
      if (v > maxVal) maxVal = v
    }
    return maxVal
  }, [pillarMetric, pillars])

  const peakIdx = useMemo(() => {
    if (maxPillarValue <= 0) return -1
    return pillars.findIndex(
      (p) =>
        (pillarMetric === 'usage' ? p.usage : p.requests) === maxPillarValue
    )
  }, [maxPillarValue, pillarMetric, pillars])

  const hoveredPoint = hoveredPillar !== null ? pillars[hoveredPillar] : null

  let headlineReadout = todayUsageDisplay
  let headlineSub = t('Monitor balance, usage, and request volume')
  if (hoveredPoint) {
    headlineReadout =
      pillarMetric === 'usage'
        ? formatQuota(hoveredPoint.usage)
        : formatNumber(hoveredPoint.requests)
    headlineSub = t('Window {{slot}} reading', { slot: hoveredPoint.label })
  } else if (pillarMetric === 'requests') {
    headlineReadout = formatNumber(recentRequests)
    headlineSub = t('Last 24h request volume')
  }

  const baseOrigin = resolveBaseOrigin(apiInfoItems[0]?.url)
  const quickSdkCmd = buildQuickSdkCommand(activeSdk, baseOrigin)
  const showLowBalanceAlert =
    Boolean(user) &&
    !lowBalanceDismissed &&
    (remainQuota <= 0 || (runwayDays !== null && runwayDays < 3))

  return (
    <div className='flex flex-col gap-4'>
      {showLowBalanceAlert && (
        <div
          role='status'
          className='flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#ff4f1f]/35 bg-[#ff4f1f]/10 px-4 py-2.5 text-xs'
        >
          <div className='flex items-center gap-2 font-medium'>
            <span
              className='inline-block size-2 shrink-0 rounded-full bg-[#ff4f1f]'
              aria-hidden='true'
            />
            <span>
              {remainQuota <= 0
                ? t(
                    'Your account balance is depleted. Top up now to keep API requests running.'
                  )
                : t(
                    'Low balance alert: estimated runway {{runway}} at current 24h burn rate.',
                    { runway: runwayDisplay }
                  )}
            </span>
          </div>
          <div className='flex items-center gap-2'>
            <Link
              to='/wallet'
              className='inline-flex h-7 items-center rounded-lg bg-[#ff4f1f] px-3 font-mono text-[11px] font-bold text-white transition-colors hover:bg-[#141413]'
            >
              {t('Top-up')}
            </Link>
            <button
              type='button'
              onClick={() => setLowBalanceDismissed(true)}
              className='text-muted-foreground hover:text-foreground cursor-pointer px-1.5 text-xs'
            >
              {t('Dismiss')}
            </button>
          </div>
        </div>
      )}
      <div className='grid gap-4 xl:grid-cols-[minmax(420px,1.02fr)_minmax(0,1.24fr)] xl:items-stretch'>
        {/* Left: Flagship 3D 4-Blade AI Optical Router Showcase */}
        <RelayRouterStage requestCount={requestCount} />

        {/* Right Column: CoreDrill 24h Pillars + E-KOOL Balance Block & Plume Quick-Connect */}
        <div className='flex min-w-0 flex-col gap-4'>
          {/* Top panel: Usage at a glance + CoreDrill Pillars */}
          <div className='fxc-paper flex flex-col justify-between gap-4 p-5'>
            <div className='flex flex-wrap items-start justify-between gap-2'>
              <div>
                <h3 className='fxc-label'>{t('Usage at a glance')}</h3>
                <p className='text-muted-foreground mt-0.5 text-xs'>
                  {headlineSub}
                </p>
              </div>
              <div
                className='inline-flex rounded-[10px] border border-[var(--fx-rule)] bg-[var(--fx-stone)] p-0.5 shadow-[var(--fx-bevel-in)]'
                role='group'
                aria-label={t('Usage at a glance')}
              >
                <button
                  type='button'
                  onClick={() => setPillarMetric('usage')}
                  aria-pressed={pillarMetric === 'usage'}
                  className={cn(
                    'cursor-pointer rounded-[7px] px-2.5 py-1 font-mono text-[11px] font-semibold transition-all',
                    pillarMetric === 'usage'
                      ? 'bg-[var(--fx-paper)] text-[var(--fx-ink)] shadow-xs'
                      : 'text-[var(--fx-mute)]'
                  )}
                >
                  {t('Cost')}
                </button>
                <button
                  type='button'
                  onClick={() => setPillarMetric('requests')}
                  aria-pressed={pillarMetric === 'requests'}
                  className={cn(
                    'cursor-pointer rounded-[7px] px-2.5 py-1 font-mono text-[11px] font-semibold transition-all',
                    pillarMetric === 'requests'
                      ? 'bg-[var(--fx-paper)] text-[var(--fx-ink)] shadow-xs'
                      : 'text-[var(--fx-mute)]'
                  )}
                >
                  {t('Requests')}
                </button>
              </div>
            </div>

            <div className='grid items-end gap-4 md:grid-cols-[164px_minmax(0,1fr)]'>
              <div className='min-w-0'>
                <div className='truncate font-mono text-[40px] leading-none font-bold tracking-tight tabular-nums'>
                  {headlineReadout}
                </div>
                <div className='text-muted-foreground mt-2 text-xs'>
                  {t('Last 24h usage')} · {t('Total Usage')}{' '}
                  {formatQuota(usedQuota)}
                </div>
                <div className='mt-3 flex flex-wrap items-center gap-2'>
                  <Button
                    variant='outline'
                    size='sm'
                    className='h-7 px-2.5 text-xs'
                    render={
                      <Link
                        to='/dashboard/$section'
                        params={{ section: 'models' }}
                      />
                    }
                  >
                    <span>{t('Analytics')}</span>
                    <ArrowRight data-icon='inline-end' />
                  </Button>
                </div>
              </div>

              <div className='cd-pillars h-[156px]'>
                {pillars.map((point, idx) => {
                  const rawVal =
                    pillarMetric === 'usage' ? point.usage : point.requests
                  const pct =
                    maxPillarValue > 0
                      ? Math.max(12, Math.round((rawVal / maxPillarValue) * 86))
                      : 14
                  const valLabel =
                    pillarMetric === 'usage'
                      ? formatQuota(point.usage)
                      : formatNumber(point.requests)
                  const isPeak = idx === peakIdx
                  const isMidHighlight = !isPeak && idx === 2 && rawVal > 0
                  return (
                    <div
                      key={point.label}
                      className={cn(
                        'cd-pil',
                        isPeak && 'is-hi',
                        isMidHighlight && 'is-blue'
                      )}
                      onMouseEnter={() => setHoveredPillar(idx)}
                      onMouseLeave={() => setHoveredPillar(null)}
                    >
                      <span className='cd-pil-v'>{valLabel}</span>
                      <div
                        className='cd-pil-bar'
                        style={{ height: `${pct}%` }}
                      />
                      <span className='cd-pil-x'>{point.label}</span>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>

          {/* Bottom 2-col row: E-KOOL Signal-Orange Balance Block + Plume Quick-Connect */}
          <div className='grid flex-1 gap-4 md:grid-cols-[1.08fr_1fr]'>
            <div className='cd-orange-block' data-wm='¥1=$1'>
              <div>
                <div className='flex items-center justify-between gap-2 font-mono text-[10.5px] tracking-wider uppercase opacity-90'>
                  <span>{t('Credit remaining')}</span>
                  <span className='inline-flex items-center gap-1.5 rounded-full bg-black/22 px-2.5 py-0.5 text-[10px] font-semibold'>
                    <span
                      className={cn(
                        'size-1.5 rounded-full',
                        HEALTH_DOT[healthLevel]
                      )}
                      aria-hidden='true'
                    />
                    {runwayDisplay}
                  </span>
                </div>

                <div className='mt-3 font-mono text-[48px] leading-none font-bold tracking-tight tabular-nums'>
                  {formatQuota(remainQuota)}
                </div>

                <div className='mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] opacity-90'>
                  <span className='inline-flex items-center gap-1'>
                    <Flame className='size-3' aria-hidden='true' />
                    {t('Last 24h usage')} {formatQuota(recentUsage)}
                  </span>
                  <span className='inline-flex items-center gap-1'>
                    {runwayDays !== null && runwayDays < 3 ? (
                      <TrendingDown className='size-3' aria-hidden='true' />
                    ) : (
                      <ShieldCheck className='size-3' aria-hidden='true' />
                    )}
                    {formatNumber(requestCount)} {t('Requests')}
                  </span>
                </div>
              </div>

              <div className='mt-4 flex items-center justify-between border-t border-white/25 pt-3'>
                <div className='flex items-center gap-2'>
                  <Link
                    to='/wallet'
                    className='inline-flex h-8 items-center rounded-full bg-white px-3.5 text-xs font-bold text-[#0a0a0a] shadow-sm transition-colors hover:bg-[#141413] hover:text-white'
                  >
                    {t('Top-up')}
                  </Link>
                  <Link
                    to='/wallet'
                    className='inline-flex h-8 items-center rounded-full border border-white/55 px-3 text-xs font-semibold text-white transition-colors hover:bg-white hover:text-[#0a0a0a]'
                  >
                    {t('Wallet')}
                  </Link>
                </div>
                <span
                  className='font-mono text-2xl leading-none'
                  aria-hidden='true'
                >
                  ↗
                </span>
              </div>
            </div>

            {/* Plume 2x2 Quick-Connect Panel */}
            <div className='fxc-paper flex flex-col justify-between gap-3 p-4 sm:p-5'>
              <div className='flex items-center justify-between gap-2'>
                <span className='text-sm font-bold'>
                  {t('Quick Connect · Endpoint')}
                </span>
                <span className='cd-led is-or size-2.5' aria-hidden='true' />
              </div>

              <div className='grid grid-cols-2 gap-2'>
                {QUICK_SDK_TILES.map((tile) => {
                  const isOn = activeSdk === tile.id
                  return (
                    <button
                      key={tile.id}
                      type='button'
                      onClick={() => setActiveSdk(tile.id)}
                      aria-pressed={isOn}
                      className={cn(
                        'flex h-[66px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border transition-all',
                        isOn
                          ? 'border-[#141413] bg-[#141413] text-white shadow-md dark:border-[#ff4f1f] dark:bg-[#ff4f1f]'
                          : 'border-[var(--fx-rule)] bg-[var(--fx-stone)] text-[var(--fx-ink)] hover:border-[var(--fx-ink)]'
                      )}
                    >
                      <span className='flex gap-1' aria-hidden='true'>
                        {tile.dotIds.map((dotId) => (
                          <i
                            key={dotId}
                            className={cn(
                              'size-1 rounded-full',
                              isOn
                                ? 'bg-[#ff4f1f] dark:bg-white'
                                : 'bg-current opacity-65'
                            )}
                          />
                        ))}
                      </span>
                      <span className='font-mono text-[10.5px] font-semibold tracking-wider'>
                        {tile.label}
                      </span>
                    </button>
                  )
                })}
              </div>

              <div className='cd-obsidian flex items-center justify-between gap-2 px-3 py-2 font-mono text-[11px]'>
                <code className='truncate text-[#ff9c7d]'>{quickSdkCmd}</code>
                <CopyButton
                  value={quickSdkCmd}
                  variant='default'
                  size='sm'
                  className='h-6 px-2 text-[10px]'
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
