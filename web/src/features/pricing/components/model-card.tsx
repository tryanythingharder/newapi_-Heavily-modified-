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
import { ChevronRight } from 'lucide-react'
import { memo, useMemo, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { getLobeIcon } from '@/lib/lobe-icon'
import { cn } from '@/lib/utils'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { DEFAULT_TOKEN_UNIT } from '../constants'
import { useBillingTime } from '../hooks/use-billing-time'
import {
  getCardExamplePrice,
  getDynamicDisplayGroupRatio,
  getDynamicPriceUnitLabelKey,
  getDynamicPricingSummary,
  isUnconfiguredTaskUsageModel,
} from '../lib/dynamic-price'
import { parseTags } from '../lib/filters'
import { isTokenBasedModel } from '../lib/model-helpers'
import {
  formatOfficialPrice,
  formatPrice,
  formatRequestPrice,
} from '../lib/price'
import { taskPriceLabel, taskUsageUnitLabel } from '../lib/task-price-display'
import { modelPalette, paletteStyle } from '../plaza/vendor-palette'
import type { PricingModel, PriceType, TokenUnit } from '../types'
import { ModelBillingModeBadge } from './model-billing-mode-badge'
import { ModelPerfBadge, type ModelPerfBadgeData } from './model-perf-badge'

export interface ModelCardProps {
  model: PricingModel
  onClick: (modelName: string) => void
  priceRate?: number
  usdExchangeRate?: number
  tokenUnit?: TokenUnit
  showRechargePrice?: boolean
  selectedGroup?: string
  perf?: ModelPerfBadgeData
}

export const ModelCard = memo(function ModelCard(props: ModelCardProps) {
  const { t, i18n } = useTranslation()
  const tokenUnit = props.tokenUnit ?? DEFAULT_TOKEN_UNIT
  const priceRate = props.priceRate ?? 1
  const usdExchangeRate = props.usdExchangeRate ?? 1
  const showRechargePrice = props.showRechargePrice ?? false
  const isTokenBased = isTokenBasedModel(props.model)
  const tokenUnitLabel = tokenUnit === 'K' ? '1K' : '1M'
  const tags = parseTags(props.model.tags)
  const groups = props.model.enable_groups || []
  const endpoints = props.model.supported_endpoint_types || []
  const modelIconKey = props.model.icon || props.model.vendor_icon
  const modelIcon = modelIconKey ? getLobeIcon(modelIconKey, 18) : null
  const initial = props.model.model_name?.charAt(0).toUpperCase() || '?'
  const isUnconfiguredTaskUsage = isUnconfiguredTaskUsageModel(props.model)
  const billingTime = useBillingTime(props.model.billing_expr)
  const currency = useSystemConfigStore((state) => state.config.currency)
  const dynamicPriceOptions = useMemo(
    () => ({
      now: billingTime === undefined ? undefined : new Date(billingTime),
      tokenUnit,
      showRechargePrice,
      priceRate,
      usdExchangeRate,
      groupRatioMultiplier: getDynamicDisplayGroupRatio(
        props.model,
        props.selectedGroup
      ),
    }),
    [
      props.model,
      props.selectedGroup,
      billingTime,
      tokenUnit,
      showRechargePrice,
      priceRate,
      usdExchangeRate,
    ]
  )
  const dynamicSummary = useMemo(
    () => getDynamicPricingSummary(props.model, dynamicPriceOptions),
    // Currency is read indirectly by the price formatter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [props.model, dynamicPriceOptions, currency]
  )
  const cardExamplePrice = useMemo(
    () => getCardExamplePrice(props.model, dynamicPriceOptions),
    // Currency is read indirectly by the price formatter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [props.model, dynamicPriceOptions, currency]
  )
  let priceSummary: ReactNode
  if (dynamicSummary) {
    const cacheReadEntries = dynamicSummary.secondaryEntries.filter(
      (entry) => entry.field === 'cacheReadPrice' && entry.unit === 'token'
    )
    // 只按次计费的任务模型没有按量单价，卡片要退回到「每次请求」的价格，
    // 否则会只剩「动态定价」而看不到金额。
    const requestEntries =
      dynamicSummary.primaryEntries.length === 0
        ? dynamicSummary.secondaryEntries.filter(
            (entry) => entry.unit === 'request'
          )
        : []
    const summaryEntries = [
      ...dynamicSummary.primaryEntries.slice(
        0,
        dynamicSummary.providerCount ? 2 : undefined
      ),
      ...requestEntries,
      ...cacheReadEntries,
    ]
    if (dynamicSummary.isSpecialExpression) {
      priceSummary = (
        <div className='col-span-full min-w-0'>
          <span className='text-warning'>
            {t('Special billing expression')}
          </span>
          <code className='text-muted-foreground mt-1 line-clamp-2 block font-mono text-xs break-all'>
            {dynamicSummary.rawExpression}
          </code>
        </div>
      )
    } else if (summaryEntries.length > 0) {
      priceSummary = (
        <>
          {summaryEntries.map((entry) => {
            const unitLabelKey = getDynamicPriceUnitLabelKey(entry)
            const unitLabel = taskUsageUnitLabel(
              entry,
              i18n.language,
              unitLabelKey ? t(unitLabelKey) : tokenUnitLabel
            )
            let label: ReactNode = null
            if (entry.labelKind !== 'schema') {
              label = t(entry.shortLabel)
            } else {
              label = taskPriceLabel(
                entry.description,
                entry.shortLabel,
                i18n.language
              )
            }
            return (
              <div
                key={entry.key}
                className={cn(
                  'pz-price',
                  dynamicSummary.isTaskUsage && 'col-span-full'
                )}
              >
                {label && <span className='pz-price-label'>{label}</span>}
                <span className='pz-price-value is-compact'>
                  <span>{entry.formattedRange ?? entry.formatted}</span>
                  <span className='pz-price-unit'> / {unitLabel}</span>
                </span>
              </div>
            )
          })}
          {dynamicSummary.isTimePricing && (
            <span className='pz-price-note col-span-full'>
              {t('Current period price')}
            </span>
          )}
          {dynamicSummary.isMixedBilling && (
            <span className='pz-price-note col-span-full'>
              {t('Token or per-call pricing')}
            </span>
          )}
          {cardExamplePrice && (
            <span className='pz-price-note col-span-full'>
              {cardExamplePrice.label} ≈ {cardExamplePrice.formatted}
            </span>
          )}
          {dynamicSummary.isTaskUsage &&
            dynamicSummary.tierCount > 1 &&
            dynamicSummary.tier?.label &&
            !summaryEntries.some((entry) => entry.formattedRange) && (
              <span className='pz-price-note col-span-full'>
                ({dynamicSummary.tier.label})
              </span>
            )}
        </>
      )
    } else {
      priceSummary = (
        <span className='pz-price-note col-span-full'>
          {dynamicSummary.hasUnconfiguredProviders
            ? t('Usage-based billing · price not configured')
            : t('Dynamic Pricing')}
        </span>
      )
    }
  } else if (isUnconfiguredTaskUsage) {
    priceSummary = (
      <span className='pz-price-note col-span-full'>
        {t('Usage-based billing · price not configured')}
      </span>
    )
  } else if (isTokenBased) {
    const prices: { type: PriceType; label: string; lead: boolean }[] = [
      { type: 'input', label: t('Input'), lead: true },
      { type: 'output', label: t('Output'), lead: true },
      ...(props.model.cache_ratio != null
        ? [{ type: 'cache' as const, label: t('Cached'), lead: false }]
        : []),
    ]
    priceSummary = prices.map((price) => {
      const pay = formatPrice(
        props.model,
        price.type,
        tokenUnit,
        showRechargePrice,
        priceRate,
        usdExchangeRate,
        props.selectedGroup
      )
      const official = formatOfficialPrice(
        props.model,
        price.type,
        tokenUnit,
        showRechargePrice
      )
      return (
        <div
          key={price.type}
          className={cn('pz-price', !price.lead && 'is-minor')}
        >
          <span className='pz-price-label'>{price.label}</span>
          <span className='pz-price-value'>{pay}</span>
          <span className='pz-price-sub'>
            <span className='pz-price-unit'> / {tokenUnitLabel}</span>
            {official !== pay && official !== '-' && (
              <s className='pz-price-official' title={t('Official price')}>
                {official}
              </s>
            )}
          </span>
        </div>
      )
    })
  } else {
    const pay = formatRequestPrice(
      props.model,
      showRechargePrice,
      priceRate,
      usdExchangeRate,
      props.selectedGroup
    )
    const official = formatOfficialPrice(
      props.model,
      'request',
      tokenUnit,
      showRechargePrice
    )
    priceSummary = (
      <div className='pz-price col-span-full'>
        <span className='pz-price-value'>{pay}</span>
        <span className='pz-price-sub'>
          <span className='pz-price-unit'> / {t('request')}</span>
          {official !== pay && official !== '-' && (
            <s className='pz-price-official' title={t('Official price')}>
              {official}
            </s>
          )}
        </span>
      </div>
    )
  }

  return (
    <article
      className='pz-tag'
      style={paletteStyle(modelPalette(props.model))}
      data-plaza-card
    >
      <header className='pz-tag-band'>
        <span className='pz-tag-icon' aria-hidden>
          {modelIcon || initial}
        </span>
        <span className='pz-tag-vendor' title={props.model.vendor_name}>
          {props.model.vendor_name || t('Other')}
        </span>
        <span className='pz-tag-hole' aria-hidden />
      </header>
      <div className='pz-tag-body'>
        <div className='pz-tag-title'>
          <h3 className='pz-tag-name' title={props.model.model_name}>
            {props.model.model_name}
          </h3>
          <CopyButton
            value={props.model.model_name}
            tooltip={t('Copy model name')}
            className='pz-copy size-7'
            iconClassName='size-3.5'
          />
        </div>
        <p className='pz-tag-desc'>
          {props.model.description || t('No description available.')}
        </p>
        {tags.length > 0 && (
          <div role='group' aria-label={t('Tags')} className='pz-tag-meta'>
            <span className='pz-meta-k'>{t('Tags')}</span>
            <span className='pz-meta-v' title={tags.join(', ')}>
              {tags.slice(0, 2).join(', ')}
            </span>
            {tags.length > 2 && (
              <span className='pz-meta-more' title={tags.slice(2).join(', ')}>
                +{tags.length - 2}
              </span>
            )}
          </div>
        )}
        <div role='group' aria-label={t('Pricing')} className='pz-tag-prices'>
          <div className='pz-tag-mode'>
            <ModelBillingModeBadge model={props.model} appearance='caption' />
            {dynamicSummary?.providerCount && (
              <span className='pz-price-note'>
                {t('{{count}} providers', {
                  count: dynamicSummary.providerCount,
                })}
                {dynamicSummary.hasUnconfiguredProviders &&
                  ` · ${t('Not configured for some providers')}`}
              </span>
            )}
          </div>
          <div className='pz-price-grid'>{priceSummary}</div>
        </div>
        {(groups.length > 0 || endpoints.length > 0) && (
          <dl className='pz-tag-dl'>
            {groups.length > 0 && (
              <div className='pz-tag-meta'>
                <dt className='pz-meta-k'>{t('Groups')}</dt>
                <dd className='pz-meta-dd'>
                  <span className='pz-meta-v' title={groups.join(', ')}>
                    {groups[0]}
                  </span>
                  {groups.length > 1 && (
                    <span
                      className='pz-meta-more'
                      title={groups.slice(1).join(', ')}
                    >
                      +{groups.length - 1}
                    </span>
                  )}
                </dd>
              </div>
            )}
            {endpoints.length > 0 && (
              <div className='pz-tag-meta'>
                <dt className='pz-meta-k'>{t('Endpoints')}</dt>
                <dd className='pz-meta-dd'>
                  <span className='pz-meta-v' title={endpoints.join(', ')}>
                    {endpoints.slice(0, 2).join(', ')}
                  </span>
                  {endpoints.length > 2 && (
                    <span
                      className='pz-meta-more'
                      title={endpoints.slice(2).join(', ')}
                    >
                      +{endpoints.length - 2}
                    </span>
                  )}
                </dd>
              </div>
            )}
          </dl>
        )}
      </div>
      <footer className='pz-tag-foot'>
        <ModelPerfBadge perf={props.perf} className='pz-perf'>
          <button
            type='button'
            className='pz-more'
            onClick={() => props.onClick(props.model.model_name || '')}
          >
            {t('Details')}
            <ChevronRight aria-hidden className='size-3.5' />
          </button>
        </ModelPerfBadge>
      </footer>
    </article>
  )
})
