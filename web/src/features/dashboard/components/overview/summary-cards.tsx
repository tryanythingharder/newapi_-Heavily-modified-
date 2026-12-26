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

import { Ticket } from '@/components/console-fridge'
import { CopyButton } from '@/components/copy-button'
import { StaggerContainer, StaggerItem } from '@/components/page-transition'
import { Button } from '@/components/ui/button'
import { getUserQuotaDates } from '@/features/dashboard/api'
import { useSummaryCardsConfig } from '@/features/dashboard/hooks/use-dashboard-config'
import { useApiInfo } from '@/features/dashboard/hooks/use-status-data'
import type { QuotaDataItem } from '@/features/dashboard/types'
import { useStatus } from '@/hooks/use-status'
import { getCurrencyLabel, isCurrencyDisplayEnabled } from '@/lib/currency'
import { formatNumber, formatQuota } from '@/lib/format'
import { requireServerSuccess } from '@/lib/server-error-message'
import { computeTimeRange } from '@/lib/time'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

import { StatCard } from '../ui/stat-card'
import { RelayRouterStage } from './relay-router-stage'

const SUMMARY_SPARKLINE_BUCKETS = 12
const PILLAR_BUCKETS = 7

type SummarySparklineKey = 'balance' | 'usage' | 'requests'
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

function buildSummarySparklines(
  data: QuotaDataItem[],
  currentBalance: number,
  start: number,
  end: number
): Record<SummarySparklineKey, number[]> {
  const usage = Array.from({ length: SUMMARY_SPARKLINE_BUCKETS }, () => 0)
  const requests = Array.from({ length: SUMMARY_SPARKLINE_BUCKETS }, () => 0)

  for (const item of data) {
    const timestamp = Number(item.created_at) || start
    const index = getBucketIndex(
      timestamp,
      start,
      end,
      SUMMARY_SPARKLINE_BUCKETS
    )
    usage[index] += Number(item.quota) || 0
    requests[index] += Number(item.count) || 0
  }

  let balance = currentBalance
  const balanceTrend = Array.from(
    { length: SUMMARY_SPARKLINE_BUCKETS },
    () => 0
  )

  for (let index = SUMMARY_SPARKLINE_BUCKETS - 1; index >= 0; index--) {
    balanceTrend[index] = Math.max(0, balance)
    balance += usage[index]
  }

  return {
    balance: balanceTrend,
    usage,
    requests,
  }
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

function getSummarySparkline(
  key: string,
  sparklineData: Record<SummarySparklineKey, number[]>
): number[] | undefined {
  if (key === 'usage') return sparklineData.usage
  if (key === 'requests') return sparklineData.requests
  return undefined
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

const HEALTH_CONFIG: Record<
  HealthLevel,
  { dotClass: string; labelKey: string }
> = {
  healthy: {
    dotClass: 'bg-[#5ee39a]',
    labelKey: 'Healthy',
  },
  caution: {
    dotClass: 'bg-[#ffd23f]',
    labelKey: 'Low balance',
  },
  critical: {
    dotClass: 'bg-red-300',
    labelKey: 'Balance depleted',
  },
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
  const { status, loading } = useStatus()
  const { items: apiInfoItems } = useApiInfo()

  const [pillarMetric, setPillarMetric] = useState<PillarMetric>('usage')
  const [hoveredPillar, setHoveredPillar] = useState<number | null>(null)
  const [activeSdk, setActiveSdk] = useState<QuickSdkId>('claude')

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

  const summaryValues = useMemo(() => {
    return {
      usedDisplay: formatQuota(usedQuota),
      requestCountDisplay: formatNumber(requestCount),
    }
  }, [requestCount, usedQuota])

  const currencyEnabledFromStore = isCurrencyDisplayEnabled()
  const statusCurrencyFlag =
    typeof status?.display_in_currency === 'boolean'
      ? Boolean(status.display_in_currency)
      : undefined
  const currencyEnabled =
    statusCurrencyFlag !== undefined
      ? statusCurrencyFlag
      : currencyEnabledFromStore
  const currencyLabel = currencyEnabled ? getCurrencyLabel() : 'Tokens'

  const sparklineData = useMemo(
    () =>
      buildSummarySparklines(
        rawTrend,
        remainQuota,
        summaryTimeRange.start_timestamp,
        summaryTimeRange.end_timestamp
      ),
    [
      rawTrend,
      remainQuota,
      summaryTimeRange.end_timestamp,
      summaryTimeRange.start_timestamp,
    ]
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
  const healthCfg = HEALTH_CONFIG[healthLevel]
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

  const items = useSummaryCardsConfig({
    ...summaryValues,
    todayUsageDisplay,
    currencyEnabled,
    currencyLabel,
  }).map((config, index) => {
    const tones = ['accent-1', 'accent-2', 'accent-3'] as const

    return {
      key: config.key,
      title: config.title,
      value: config.value,
      desc: config.description,
      icon: config.icon,
      tone: tones[index] ?? 'accent-3',
      sparkline:
        config.key === 'todayUsage'
          ? sparklineData.usage
          : getSummarySparkline(config.key, sparklineData),
      sparklineVariant: 'line' as const,
    }
  })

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

  return (
    <div className='grid gap-4 xl:grid-cols-[minmax(360px,0.96fr)_minmax(0,1.3fr)] xl:items-stretch'>
      {/* Left: Flagship 3D 4-Blade AI Optical Router Showcase */}
      <RelayRouterStage requestCount={requestCount} />

      {/* Right Column: CoreDrill 24h Pillars + E-KOOL Balance Block & Plume Quick-Connect */}
      <div className='flex min-w-0 flex-col gap-4'>
        {/* Top panel: Usage at a glance + CoreDrill Pillars */}
        <div className='fxc-paper flex flex-col gap-4 p-4 sm:p-5'>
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

          <div className='grid items-end gap-4 md:grid-cols-[152px_minmax(0,1fr)]'>
            <div className='min-w-0'>
              <div className='truncate font-mono text-[34px] leading-none font-bold tracking-tight tabular-nums'>
                {headlineReadout}
              </div>
              <div className='text-muted-foreground mt-1.5 text-xs'>
                {t('Last 24h usage')}
              </div>
              <Button
                variant='outline'
                size='sm'
                className='mt-3 h-7 px-2.5 text-xs'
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

            <div className='cd-pillars'>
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
                    <div className='cd-pil-bar' style={{ height: `${pct}%` }} />
                    <span className='cd-pil-x'>{point.label}</span>
                  </div>
                )
              })}
            </div>
          </div>

          <StaggerContainer className='grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3'>
            {items.map((it) => (
              <StaggerItem key={it.key} className='fxc-cell'>
                <StatCard
                  title={it.title}
                  value={it.value}
                  description={it.desc}
                  icon={it.icon}
                  tone={it.tone}
                  sparkline={it.sparkline}
                  sparklineVariant={it.sparklineVariant}
                  loading={loading}
                  compactMobile
                />
              </StaggerItem>
            ))}
          </StaggerContainer>
        </div>

        {/* Bottom 2-col row: E-KOOL Signal-Orange Balance Card + Plume Quick-Connect */}
        <div className='grid flex-1 gap-4 md:grid-cols-[1.08fr_1fr]'>
          <Ticket
            tone='orange'
            className='justify-between gap-3 px-5 py-5'
            notchY='58%'
          >
            <div className='flex items-center justify-between gap-2'>
              <span className='fxc-ticket-k'>{t('Credit remaining')}</span>
              <span className='inline-flex items-center gap-1.5 rounded-full bg-black/20 px-2.5 py-0.5 text-[11px] font-semibold'>
                <span
                  className={cn('size-2 rounded-full', healthCfg.dotClass)}
                  aria-hidden='true'
                />
                {t(healthCfg.labelKey)}
              </span>
            </div>

            <div className='fxc-ticket-v'>{formatQuota(remainQuota)}</div>

            <hr className='fxc-ticket-rule' />

            <div className='grid grid-cols-2 gap-3 text-[12px]'>
              <div className='min-w-0'>
                <div className='flex items-center gap-1 font-semibold opacity-80'>
                  <Flame className='size-3 shrink-0' aria-hidden='true' />
                  <span className='truncate'>{t('Last 24h usage')}</span>
                </div>
                <div className='mt-1 truncate font-mono text-sm font-bold tabular-nums'>
                  {formatQuota(recentUsage)}
                </div>
              </div>
              <div className='min-w-0'>
                <div className='flex items-center gap-1 font-semibold opacity-80'>
                  {runwayDays !== null && runwayDays < 3 ? (
                    <TrendingDown
                      className='size-3 shrink-0'
                      aria-hidden='true'
                    />
                  ) : (
                    <ShieldCheck
                      className='size-3 shrink-0'
                      aria-hidden='true'
                    />
                  )}
                  <span className='truncate'>{t('Runway')}</span>
                </div>
                <div className='mt-1 truncate font-mono text-sm font-bold tabular-nums'>
                  {runwayDisplay}
                </div>
              </div>
            </div>

            <Button className='justify-between' render={<Link to='/wallet' />}>
              <span>{t('Wallet')}</span>
              <ArrowRight data-icon='inline-end' />
            </Button>
          </Ticket>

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
                      'flex h-[62px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border transition-all',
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
  )
}
