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

import { payPrice, type PriceRates } from '@/features/home/fridge/provider-data'

import { getDisplayGroupRatio } from '../lib/model-helpers'
import { formatOfficialPrice, formatPrice } from '../lib/price'
import type { PricingModel, TokenUnit } from '../types'

export interface PlazaHeroProps {
  modelCount: number
  vendorCount: number
  groupCount: number
  /** model whose price the billing formula walks through */
  sample?: PricingModel
  selectedGroup: string
  tokenUnit: TokenUnit
  showRechargePrice: boolean
  rates: PriceRates
  vendorName?: string
}

function formatRatio(ratio: number): string {
  return `×${+ratio.toFixed(3)}`
}

/**
 * Freezer door of the model square: the title, site totals, and the billing
 * formula worked through with a real model's input price.
 */
export function PlazaHero(props: PlazaHeroProps) {
  const { t } = useTranslation()
  const sample = props.sample
  const unit = props.tokenUnit === 'K' ? '1K' : '1M'
  const rate = payPrice(1, 1, props.rates)

  const stats = [
    { value: props.modelCount, label: t('Models') },
    { value: props.vendorCount, label: t('Vendors') },
    { value: props.groupCount, label: t('Groups') },
  ]

  return (
    <header className='pz-hero'>
      <div className='pz-hero-title'>
        <p className='pz-kicker'>
          <b>INDEX № 02</b>
          <span>/MODELS</span>
          <span>{props.vendorName ?? t('All Vendors')}</span>
        </p>
        <h1>
          <span className='pz-h-cjk'>{t('Model Square')}</span>
          <span className='pz-h-lat' aria-hidden>
            MODEL <em>PLAZA</em>
          </span>
        </h1>
        <p className='pz-hero-sub'>
          {t(
            'Discover curated AI models, compare pricing and capabilities, and choose the right model for every scenario.'
          )}
        </p>
      </div>

      <div className='pz-hero-side'>
        <div className='pz-stamp' aria-hidden>
          <svg viewBox='0 0 120 120'>
            <defs>
              <path
                id='pz-stamp-ring'
                d='M60,60 m-46,0 a46,46 0 1,1 92,0 a46,46 0 1,1 -92,0'
              />
            </defs>
            <text>
              <textPath href='#pz-stamp-ring'>
                {t('Official price · group ratio · failed = free')} ·
              </textPath>
            </text>
          </svg>
          <b>{rate}</b>
          <i>= $1</i>
        </div>
        <dl className='pz-stats'>
          {stats.map((stat) => (
            <div key={stat.label}>
              <dt>{stat.label}</dt>
              <dd>{stat.value.toLocaleString()}</dd>
            </div>
          ))}
        </dl>
      </div>

      {sample && (
        <div className='pz-formula' aria-label={t('How prices are calculated')}>
          <span className='pz-formula-tag'>{t('Price formula')}</span>
          <span className='pz-formula-term'>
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
          <span className='pz-formula-op'>×</span>
          <span className='pz-formula-term'>
            <i>{t('Group ratio')}</i>
            <b>
              {formatRatio(getDisplayGroupRatio(sample, props.selectedGroup))}
            </b>
          </span>
          {props.showRechargePrice && (
            <>
              <span className='pz-formula-op'>×</span>
              <span className='pz-formula-term'>
                <i>{t('Top-up rate')}</i>
                <b>{t('{{rate}} = $1', { rate })}</b>
              </span>
            </>
          )}
          <span className='pz-formula-op'>=</span>
          <span className='pz-formula-term is-pay'>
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
          <span className='pz-formula-note'>
            {t('per {{unit}} input tokens · {{model}}', {
              unit,
              model: sample.model_name,
            })}
          </span>
          <span className='pz-formula-flags'>
            <span>{t('Failed requests are free')}</span>
            <span>{t('Automatic route switching')}</span>
          </span>
        </div>
      )}
    </header>
  )
}
