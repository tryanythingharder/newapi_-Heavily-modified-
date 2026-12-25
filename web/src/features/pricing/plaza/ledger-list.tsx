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
import { useContext } from 'react'
import { useTranslation } from 'react-i18next'

import {
  formatLatency,
  formatUptimePct,
  getSuccessRateDotClass,
  getSuccessRateTextClass,
} from '@/features/performance-metrics/lib/format'
import { cn } from '@/lib/utils'

import { LedgerPerfContext } from './perf-context'

/** Compact chips for a ledger cell (groups with their ratio, endpoints). */
export function LedgerList(props: {
  items: string[]
  ratios?: Record<string, number>
}) {
  if (props.items.length === 0) {
    return <span className='pz-dim'>—</span>
  }
  return (
    <ul className='pz-ledger-list' title={props.items.join(', ')}>
      {props.items.map((item) => (
        <li key={item}>
          {item}
          {props.ratios?.[item] != null && (
            <span className='pz-ledger-ratio'>×{props.ratios[item]}</span>
          )}
        </li>
      ))}
    </ul>
  )
}

/** Latency, success rate and the latest hourly samples of one model. */
export function LedgerPerfCell(props: { modelName: string }) {
  const { t } = useTranslation()
  const perf = useContext(LedgerPerfContext).get(props.modelName)
  const rate = perf?.success_rate ?? Number.NaN
  const samples = (perf?.recent_success_series ?? [])
    .filter((p) => Number.isFinite(p.success_rate))
    .slice(-12)
  return (
    <div className='pz-ledger-perf'>
      <span>
        <i>{t('Latency short')}</i>
        {formatLatency(perf?.avg_latency_ms ?? Number.NaN)}
      </span>
      <span
        className={cn(Number.isFinite(rate) && getSuccessRateTextClass(rate))}
      >
        <i>{t('Success rate')}</i>
        {formatUptimePct(rate)}
      </span>
      {samples.length > 0 && (
        <span className='pz-ledger-strip' aria-hidden>
          {samples.map((p) => (
            <b key={p.ts} className={getSuccessRateDotClass(p.success_rate)} />
          ))}
        </span>
      )}
    </div>
  )
}
