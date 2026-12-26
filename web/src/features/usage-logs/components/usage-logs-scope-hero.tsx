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
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { formatNumber, formatQuota } from '@/lib/format'
import { cn } from '@/lib/utils'

const SCOPE_COLS = 24
const SCOPE_RULER = Array.from({ length: 33 }, (_, i) => i)

function getScopeTickClass(tick: number): string | undefined {
  if (tick === 28) return 'cur'
  if (tick % 8 === 0) return 'maj'
  return undefined
}

export interface UsageLogsScopeHeroProps {
  logs: Record<string, unknown>[]
  total: number
}

export function UsageLogsScopeHero(props: UsageLogsScopeHeroProps) {
  const { t } = useTranslation()
  const [hoverCol, setHoverCol] = useState<number | null>(null)

  const summary = useMemo(() => {
    let pageQuota = 0
    let pageTokens = 0
    let latSum = 0
    let latCount = 0
    const modelMap = new Map<string, { quota: number; count: number }>()
    const buckets = Array.from({ length: SCOPE_COLS }, (_, hr) => ({
      hour: hr,
      id: `hr-${hr}`,
      count: 0,
      quota: 0,
      hasError: false,
    }))

    for (const item of props.logs) {
      const q = Number(item.quota) || 0
      const pTok = Number(item.prompt_tokens) || 0
      const cTok = Number(item.completion_tokens) || 0
      const useTime = Number(item.use_time) || 0
      const ts = Number(item.created_at) || 0
      const model = String(item.model_name || 'unknown')
      const logType = Number(item.type) || 0

      pageQuota += q
      pageTokens += pTok + cTok
      if (useTime > 0) {
        latSum += useTime
        latCount += 1
      }

      const prev = modelMap.get(model) ?? { quota: 0, count: 0 }
      prev.quota += q
      prev.count += 1
      modelMap.set(model, prev)

      const hr = ts > 0 ? new Date(ts * 1000).getHours() : 0
      const b = buckets[hr % SCOPE_COLS]
      b.count += 1
      b.quota += q
      if (logType === 5) b.hasError = true
    }

    const topModels = [...modelMap.entries()]
      .sort((a, b) => b[1].quota - a[1].quota)
      .slice(0, 5)
    let maxModelQuota = 0
    for (const [, v] of topModels) {
      if (v.quota > maxModelQuota) maxModelQuota = v.quota
    }
    let maxBucket = 0
    for (const b of buckets) {
      if (b.count > maxBucket) maxBucket = b.count
    }

    const avgLatency = latCount > 0 ? `${(latSum / latCount).toFixed(2)}s` : '—'

    return {
      pageQuota,
      pageTokens,
      avgLatency,
      topModels,
      maxModelQuota,
      buckets,
      maxBucket,
    }
  }, [props.logs])

  const hovered = hoverCol !== null ? summary.buckets[hoverCol] : null

  return (
    <div className='mb-4 grid gap-4 xl:grid-cols-[1.42fr_1fr] xl:items-stretch'>
      {/* Left: Plume Matte Obsidian 24H Dot-Matrix Oscilloscope */}
      <div className='cd-obsidian flex flex-col justify-between p-5'>
        <div>
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <div>
              <div className='font-mono text-[10px] tracking-[0.12em] text-[#ff4f1f] uppercase'>
                TELEMETRY OSCILLOSCOPE · 24H
              </div>
              <div className='mt-0.5 text-sm font-bold text-[#f4f1ea]'>
                {t('Call Activity & Token Distribution')}
              </div>
            </div>
            <span className='font-mono text-[11px] text-[#f4f1ea]/70'>
              {hovered
                ? `${String(hoverCol).padStart(2, '0')}:00 · ${hovered.count} reqs · ${formatQuota(hovered.quota)}`
                : `${formatNumber(props.total)} ${t('Requests')}`}
            </span>
          </div>

          <div className='cd-dm-scope mt-4'>
            {summary.buckets.map((bucket) => {
              const dots =
                summary.maxBucket > 0
                  ? Math.max(
                      2,
                      Math.round((bucket.count / summary.maxBucket) * 9)
                    )
                  : ((bucket.hour * 3 + 2) % 5) + 2
              const dotIds = Array.from(
                { length: dots },
                (_, d) => `${bucket.id}-d${d}`
              )
              return (
                <div
                  key={bucket.id}
                  className='cd-dm-col'
                  onMouseEnter={() => setHoverCol(bucket.hour)}
                  onMouseLeave={() => setHoverCol(null)}
                >
                  {dotIds.map((dotId, dIdx) => {
                    let cls = ''
                    if (dIdx === 0 && bucket.hasError) cls = 'or'
                    else if (dIdx === 0 && bucket.count > 0) cls = 'ok'
                    else if (bucket.count > 0 && dIdx < 4) cls = 'hi'
                    return <i key={dotId} className={cls || undefined} />
                  })}
                </div>
              )
            })}
          </div>

          <div className='mt-3'>
            <div className='cd-ruler'>
              {SCOPE_RULER.map((tick) => (
                <span key={tick} className={getScopeTickClass(tick)} />
              ))}
            </div>
            <div className='mt-1 flex justify-between font-mono text-[9.5px] text-[#f4f1ea]/50'>
              <span>00:00</span>
              <span>08:00</span>
              <span>16:00</span>
              <span>23:00</span>
            </div>
          </div>
        </div>

        <div className='mt-3 grid grid-cols-4 gap-3 border-t border-white/12 pt-3'>
          <div>
            <span className='block font-mono text-[9.5px] text-[#f4f1ea]/50 uppercase'>
              TOTAL LOGS
            </span>
            <strong className='mt-0.5 block font-mono text-xl leading-none text-[#f4f1ea]'>
              {formatNumber(props.total)}
            </strong>
          </div>
          <div>
            <span className='block font-mono text-[9.5px] text-[#f4f1ea]/50 uppercase'>
              PAGE COST
            </span>
            <strong className='mt-0.5 block font-mono text-xl leading-none text-[#ff4f1f]'>
              {formatQuota(summary.pageQuota)}
            </strong>
          </div>
          <div>
            <span className='block font-mono text-[9.5px] text-[#f4f1ea]/50 uppercase'>
              TOKENS
            </span>
            <strong className='mt-0.5 block font-mono text-xl leading-none text-[#5ee39a]'>
              {formatNumber(summary.pageTokens)}
            </strong>
          </div>
          <div>
            <span className='block font-mono text-[9.5px] text-[#f4f1ea]/50 uppercase'>
              AVG TIME
            </span>
            <strong className='mt-0.5 block font-mono text-xl leading-none text-[#f4f1ea]'>
              {summary.avgLatency}
            </strong>
          </div>
        </div>
      </div>

      {/* Right: CoreDrill Model Share Breakdown */}
      <div className='fxc-paper flex flex-col justify-between p-5'>
        <div className='flex items-center justify-between gap-2'>
          <div>
            <div className='text-sm font-bold'>{t('Model Cost Breakdown')}</div>
            <div className='text-muted-foreground mt-0.5 text-xs'>
              {t('Current page distribution by model')}
            </div>
          </div>
          <span className='fxc-tag'>
            {summary.topModels.length} {t('Models')}
          </span>
        </div>

        <div className='mt-3 grid h-[132px] grid-cols-5 items-end gap-2.5'>
          {summary.topModels.map(([model, info], idx) => {
            const pct =
              summary.maxModelQuota > 0
                ? Math.max(
                    16,
                    Math.round((info.quota / summary.maxModelQuota) * 88)
                  )
                : 18
            const shortName = model.split('/').pop() ?? model
            return (
              <div
                key={model}
                className={cn(
                  'cd-pil',
                  idx === 0 && 'is-hi',
                  idx === 1 && 'is-blue'
                )}
              >
                <span className='cd-pil-v'>{formatQuota(info.quota)}</span>
                <div className='cd-pil-bar' style={{ height: `${pct}%` }} />
                <span className='cd-pil-x max-w-full truncate' title={model}>
                  {shortName}
                </span>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
