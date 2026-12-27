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
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { PriceRates } from '@/features/home/fridge/provider-data'
import { toIntlLocale } from '@/i18n/languages'
import { formatBillingCurrencyFromUSD } from '@/lib/currency'
import { formatNumber } from '@/lib/format'

import { getDisplayGroupRatio } from '../lib/model-helpers'
import {
  calculateTokenPrice,
  formatOfficialPrice,
  formatPrice,
  formatRechargeEquivalenceRate,
  resolveEffectiveOfficialTokenPrices,
  stripTrailingZeros,
} from '../lib/price'
import type { PricingModel, TokenUnit } from '../types'
import { formatMultiplier } from './vendor-palette'

export interface PlazaHeroProps {
  modelCount: number
  vendorCount: number
  groupCount: number
  /** Model whose real prices the billing formula & sample invoice illustrate. */
  sample?: PricingModel
  selectedGroup: string
  tokenUnit: TokenUnit
  showRechargePrice: boolean
  rates: PriceRates
  vendorName?: string
  dataUpdatedAt?: number
  isFetching?: boolean
  onRefresh?: () => void
}

const SYNC_INTERVAL_SEC = 60
const RING_CIRCUMFERENCE = 100.53

function formatSyncTimestamp(
  timestamp: number | undefined,
  locale: string | undefined
) {
  const date = timestamp ? new Date(timestamp) : new Date()
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  const hh = String(date.getHours()).padStart(2, '0')
  const mm = String(date.getMinutes()).padStart(2, '0')
  if (locale?.startsWith('zh')) {
    return `${y}-${m}-${d} ${hh}:${mm}`
  }
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

/**
 * Masthead of the v7 Model Plaza: dot-grid header, giant title, rotating
 * ¥1=$1 seal, bordered stats + live sync pill, and the black billing-formula bar.
 */
export function PlazaHero(props: PlazaHeroProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const sample = props.sample
  const unit = props.tokenUnit === 'K' ? '1K' : '1M'
  const rate = formatRechargeEquivalenceRate(props.rates)
  const isEnglishUi = (i18n.resolvedLanguage || i18n.language).startsWith('en')

  const [timerState, setTimerState] = useState({
    anchor: props.dataUpdatedAt,
    seconds: SYNC_INTERVAL_SEC,
  })
  const countdown =
    timerState.anchor === props.dataUpdatedAt
      ? timerState.seconds
      : SYNC_INTERVAL_SEC

  useEffect(() => {
    const id = window.setInterval(() => {
      setTimerState((prev) => {
        const cur =
          prev.anchor === props.dataUpdatedAt ? prev.seconds : SYNC_INTERVAL_SEC
        return {
          anchor: props.dataUpdatedAt,
          seconds: cur <= 1 ? SYNC_INTERVAL_SEC : cur - 1,
        }
      })
    }, 1000)
    return () => window.clearInterval(id)
  }, [props.dataUpdatedAt])

  const ringOffset = RING_CIRCUMFERENCE * (1 - countdown / SYNC_INTERVAL_SEC)
  const stampText = formatSyncTimestamp(props.dataUpdatedAt, locale)

  let sampleBill = null
  if (sample) {
    const groupRatio = getDisplayGroupRatio(sample, props.selectedGroup)
    const effective = resolveEffectiveOfficialTokenPrices(sample)
    const inputUsd = effective
      ? effective.input
      : calculateTokenPrice(sample, 'input', 1)
    const outputUsd = effective
      ? effective.output
      : calculateTokenPrice(sample, 'output', 1)
    const cacheUsd = effective
      ? (effective.cacheRead ?? Number.NaN)
      : calculateTokenPrice(sample, 'cache', 1)
    const hasCache = Number.isFinite(cacheUsd)
    const officialCallUsd =
      (12_000 * inputUsd +
        (hasCache ? 48_000 * cacheUsd : 0) +
        2_000 * outputUsd) /
      1_000_000
    const payMultiplier = props.showRechargePrice
      ? (groupRatio * props.rates.priceRate) / props.rates.usdExchangeRate
      : groupRatio
    const payCallUsd = officialCallUsd * payMultiplier
    const payCallText = stripTrailingZeros(
      formatBillingCurrencyFromUSD(payCallUsd, {
        digitsLarge: 4,
        digitsSmall: 4,
        abbreviate: false,
      })
    )
    const officialCallText = props.showRechargePrice
      ? `$${stripTrailingZeros(officialCallUsd.toFixed(4))}`
      : stripTrailingZeros(
          formatBillingCurrencyFromUSD(officialCallUsd, {
            digitsLarge: 4,
            digitsSmall: 4,
            abbreviate: false,
          })
        )
    const savingsPct = groupRatio < 1 ? Math.round((1 - groupRatio) * 100) : 0

    sampleBill = {
      modelName: sample.model_name,
      hasCache,
      payCallText,
      officialCallText,
      savingsPct,
      groupRatio,
    }
  }

  return (
    <header className='pz-hero'>
      <div className='pz-wrap'>
        <div className='pz-hero-a'>
          <div className='pz-hero-title'>
            <div className='pz-kicker'>
              <b>INDEX № 02</b>
              <span>/MODELS · {props.vendorName ?? t('Model pricing')}</span>
              <span>
                {t('{{rate}} = $1 · Pay official USD prices directly', {
                  rate,
                })}
              </span>
            </div>
            <h1>
              {!isEnglishUi && (
                <span className='pz-h-cj'>{t('Model Square')}</span>
              )}
              <span className='pz-h-lat'>
                MODEL <em>PLAZA</em>
              </span>
            </h1>
          </div>

          <div className='pz-stats'>
            <div className='pz-stamp' aria-hidden='true'>
              <svg viewBox='0 0 104 104' width='92' height='92'>
                <defs>
                  <path
                    id='pz-stamp-ring'
                    d='M52,52 m-41,0 a41,41 0 1,1 82,0 a41,41 0 1,1 -82,0'
                  />
                </defs>
                <circle
                  cx='52'
                  cy='52'
                  r='50'
                  fill='#F2EFE6'
                  stroke='#0A0A0A'
                  strokeWidth='2'
                />
                <text
                  fontSize='10'
                  letterSpacing='2.2'
                  fill='#0A0A0A'
                  className='pz-stamp-txt'
                >
                  <textPath href='#pz-stamp-ring'>
                    {t('Official price · group ratio · failed = free')} ·{' '}
                  </textPath>
                </text>
              </svg>
              <div className='pz-stamp-core'>
                <span>{rate}</span>
                <span>=$1</span>
              </div>
            </div>

            <div className='pz-stat'>
              <div className='pz-stat-n'>
                {formatNumber(props.modelCount, locale)}
              </div>
              <div className='pz-stat-l'>{t('Models')}</div>
            </div>
            <div className='pz-stat'>
              <div className='pz-stat-n'>
                {formatNumber(props.vendorCount, locale)}
              </div>
              <div className='pz-stat-l'>{t('Vendors')}</div>
            </div>
            <div className='pz-stat'>
              <div className='pz-stat-n'>
                {formatNumber(props.groupCount, locale)}
              </div>
              <div className='pz-stat-l'>{t('Public groups')}</div>
            </div>
            <div className='pz-stat is-sync'>
              <div className='pz-ringc' aria-hidden='true'>
                <svg viewBox='0 0 38 38'>
                  <circle
                    cx='19'
                    cy='19'
                    r='16'
                    fill='none'
                    stroke='rgba(10,10,10,0.12)'
                    strokeWidth='3'
                  />
                  <circle
                    cx='19'
                    cy='19'
                    r='16'
                    fill='none'
                    stroke='#FF4F1F'
                    strokeWidth='3'
                    strokeLinecap='round'
                    strokeDasharray={RING_CIRCUMFERENCE}
                    strokeDashoffset={ringOffset}
                  />
                </svg>
                <b>{countdown}</b>
              </div>
              <div className='pz-sync-t'>
                <div>
                  <span className='pz-livedot' aria-hidden='true' />
                  {t('Updated {{time}}', { time: stampText })}
                </div>
                <div>
                  <span>{t('Live pricing')} · </span>
                  <button
                    type='button'
                    className='pz-sync-btn'
                    disabled={props.isFetching}
                    onClick={() => {
                      setTimerState({
                        anchor: props.dataUpdatedAt,
                        seconds: SYNC_INTERVAL_SEC,
                      })
                      props.onRefresh?.()
                    }}
                  >
                    {props.isFetching ? t('Syncing...') : t('Sync now')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {sample && sampleBill && (
          <div
            className='pz-formula'
            aria-label={t('How prices are calculated')}
          >
            <div className='pz-formula-lab'>{t('Price formula')}</div>
            <div className='pz-formula-eq'>
              <span className='pz-tok'>
                <i>{t('Official price')}</i>
                <b>
                  {formatOfficialPrice(
                    sample,
                    'input',
                    props.tokenUnit,
                    props.showRechargePrice
                  )}
                </b>
              </span>
              <span className='pz-op'>×</span>
              <span className='pz-tok'>
                <i>{t('Group ratio')}</i>
                <b>{formatMultiplier(sampleBill.groupRatio)}</b>
              </span>
              <span className='pz-op'>=</span>
              <span className='pz-tok is-pay'>
                <i>{t('You pay')}</i>
                <b>
                  {formatPrice(
                    sample,
                    'input',
                    props.tokenUnit,
                    props.showRechargePrice,
                    props.rates.priceRate,
                    props.rates.usdExchangeRate,
                    props.selectedGroup
                  )}
                </b>
              </span>
              <span className='pz-formula-rate'>
                /{unit} {t('Input')} · {rate}=$1
              </span>
            </div>

            <div className='pz-formula-bill'>
              <span>{t('Sample bill')}</span>
              <span className='pz-bill-model'>{sampleBill.modelName}</span>
              <span className='pz-bill-tokens'>
                {sampleBill.hasCache
                  ? t('12K in + 48K cache + 2K out')
                  : t('12K in + 2K out')}
              </span>
              <span>=</span>
              <b>{sampleBill.payCallText}</b>
              {sampleBill.officialCallText !== sampleBill.payCallText && (
                <s>
                  {t('Official')} {sampleBill.officialCallText}
                </s>
              )}
              {sampleBill.savingsPct > 0 && (
                <span className='pz-bill-save'>
                  {t('Save {{pct}}%', { pct: sampleBill.savingsPct })}
                </span>
              )}
            </div>

            <div className='pz-formula-perks'>
              <span>{t('Failed requests are free')}</span>
              <span>{t('Automatic route switching')}</span>
            </div>
          </div>
        )}
      </div>
    </header>
  )
}
