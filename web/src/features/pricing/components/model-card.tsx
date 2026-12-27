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
import { AlignLeft, ChevronRight, Eye, Pin, Wrench, Zap } from 'lucide-react'
import {
  memo,
  useCallback,
  useMemo,
  useRef,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from 'react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { getLobeIcon } from '@/lib/lobe-icon'
import { isRecentModel } from '@/lib/model-changelog'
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
import { withBasePricing } from '../lib/plugin-pricing'
import {
  formatOfficialPrice,
  formatPrice,
  formatRequestPrice,
} from '../lib/price'
import { taskPriceLabel, taskUsageUnitLabel } from '../lib/task-price-display'
import {
  formatMultiplier,
  getActiveDisplayGroup,
  modelPalette,
  paletteStyle,
} from '../plaza/vendor-palette'
import type { PricingModel, TokenUnit } from '../types'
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
  usableGroup?: Record<string, { desc: string; ratio: number }>
  perf?: ModelPerfBadgeData
  pinned?: boolean
  onTogglePin?: (modelName: string) => void
  reducedMotion?: boolean
}

function formatContextCompact(tokens: number): string {
  if (tokens >= 1_000_000) {
    const val = tokens / 1_000_000
    return `${Number.isInteger(val) ? val : val.toFixed(1)}M`
  }
  if (tokens >= 1_000) {
    return `${Math.round(tokens / 1_000)}K`
  }
  return String(tokens)
}

function getCapabilityIcons(model: PricingModel) {
  const caps = new Set(model.capabilities ?? [])
  const tagText = (model.tags ?? '').toLowerCase()
  const items: { key: string; title: string; icon: ReactNode }[] = []
  if (
    caps.has('vision') ||
    model.input_modalities?.includes('image') ||
    tagText.includes('vision') ||
    tagText.includes('视觉')
  ) {
    items.push({
      key: 'vision',
      title: 'Vision',
      icon: <Eye className='size-3' aria-hidden='true' />,
    })
  }
  if (
    caps.has('tools') ||
    caps.has('function_calling') ||
    tagText.includes('tool') ||
    tagText.includes('工具')
  ) {
    items.push({
      key: 'tools',
      title: 'Tools',
      icon: <Wrench className='size-3' aria-hidden='true' />,
    })
  }
  if (
    caps.has('reasoning') ||
    tagText.includes('reason') ||
    tagText.includes('think') ||
    tagText.includes('推理')
  ) {
    items.push({
      key: 'reasoning',
      title: 'Reasoning',
      icon: <Zap className='size-3' aria-hidden='true' />,
    })
  }
  if (
    (model.context_length ?? 0) >= 128_000 ||
    tagText.includes('long') ||
    tagText.includes('长上下文')
  ) {
    items.push({
      key: 'long',
      title: 'Long context',
      icon: <AlignLeft className='size-3' aria-hidden='true' />,
    })
  }
  return items
}

export const ModelCard = memo(function ModelCard(props: ModelCardProps) {
  const { t, i18n } = useTranslation()
  const cardRef = useRef<HTMLElement>(null)
  const tokenUnit = props.tokenUnit ?? DEFAULT_TOKEN_UNIT
  const priceRate = props.priceRate ?? 1
  const usdExchangeRate = props.usdExchangeRate ?? 1
  const showRechargePrice = props.showRechargePrice ?? false
  // Prices summarise the model-level price when ordinary requests pay it.
  const model = useMemo(() => withBasePricing(props.model), [props.model])
  const isTokenBased = isTokenBasedModel(model)
  const tokenUnitLabel = tokenUnit === 'K' ? '1K' : '1M'
  const tags = parseTags(props.model.tags)
  const groups = props.model.enable_groups || []
  const endpoints = props.model.supported_endpoint_types || []
  const modelIconKey = props.model.icon || props.model.vendor_icon
  const modelIcon = modelIconKey ? getLobeIcon(modelIconKey, 15) : null
  const initial =
    props.model.vendor_name?.charAt(0).toUpperCase() ||
    props.model.model_name?.charAt(0).toUpperCase() ||
    '?'
  const isUnconfiguredTaskUsage = isUnconfiguredTaskUsageModel(model)
  const billingTime = useBillingTime(model.billing_expr)
  const currency = useSystemConfigStore((state) => state.config.currency)
  const activeGroup = useMemo(
    () =>
      getActiveDisplayGroup(
        props.model,
        props.selectedGroup,
        props.usableGroup
      ),
    [props.model, props.selectedGroup, props.usableGroup]
  )
  const capabilityIcons = useMemo(
    () => getCapabilityIcons(props.model),
    [props.model]
  )

  const handlePointerMove = useCallback(
    (e: PointerEvent<HTMLElement>) => {
      if (props.reducedMotion) return
      const el = cardRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      if (!rect.width || !rect.height) return
      const px = (e.clientX - rect.left) / rect.width
      const py = (e.clientY - rect.top) / rect.height
      const rx = (0.5 - py) * 7
      const ry = (px - 0.5) * 9
      el.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`)
      el.style.setProperty('--my', `${(py * 100).toFixed(1)}%`)
      el.style.setProperty('--sx', `${(140 - px * 160).toFixed(1)}%`)
      el.style.transform = `perspective(900px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) translateY(-4px)`
    },
    [props.reducedMotion]
  )

  const handlePointerLeave = useCallback(() => {
    const el = cardRef.current
    if (!el) return
    el.style.transform = ''
  }, [])

  const handleCardClick = useCallback(
    (e: MouseEvent<HTMLElement>) => {
      const target = e.target as HTMLElement | null
      if (target?.closest('button, a')) return
      props.onClick(props.model.model_name || '')
    },
    [props]
  )

  const dynamicPriceOptions = useMemo(
    () => ({
      now: billingTime === undefined ? undefined : new Date(billingTime),
      tokenUnit,
      showRechargePrice,
      priceRate,
      usdExchangeRate,
      groupRatioMultiplier: getDynamicDisplayGroupRatio(
        model,
        props.selectedGroup
      ),
    }),
    [
      model,
      props.selectedGroup,
      billingTime,
      tokenUnit,
      showRechargePrice,
      priceRate,
      usdExchangeRate,
    ]
  )

  const dynamicSummary = useMemo(
    () => getDynamicPricingSummary(model, dynamicPriceOptions),
    // Currency is read indirectly by the price formatter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [model, dynamicPriceOptions, currency]
  )

  const cardExamplePrice = useMemo(
    () => getCardExamplePrice(model, dynamicPriceOptions),
    // Currency is read indirectly by the price formatter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [model, dynamicPriceOptions, currency]
  )

  let priceSummary: ReactNode
  let cacheLine: ReactNode = null

  if (dynamicSummary) {
    const cacheReadEntries = dynamicSummary.secondaryEntries.filter(
      (entry) => entry.field === 'cacheReadPrice' && entry.unit === 'token'
    )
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
          <span className='pz-warn-txt'>{t('Special billing expression')}</span>
          <code className='pz-raw-expr'>{dynamicSummary.rawExpression}</code>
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
            const label: ReactNode =
              entry.labelKind !== 'schema'
                ? t(entry.shortLabel)
                : taskPriceLabel(
                    entry.description,
                    entry.shortLabel,
                    i18n.language
                  )
            return (
              <div
                key={entry.key}
                className={cn(
                  'pz-pc',
                  (dynamicSummary.isTaskUsage || summaryEntries.length === 1) &&
                    'col-span-full'
                )}
              >
                {label && <div className='pz-pc-k'>{label}</div>}
                <div className='pz-pc-v is-compact'>
                  <span>{entry.formattedRange ?? entry.formatted}</span>
                  <span className='pz-pc-u'> / {unitLabel}</span>
                </div>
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
    const inputPay = formatPrice(
      model,
      'input',
      tokenUnit,
      showRechargePrice,
      priceRate,
      usdExchangeRate,
      props.selectedGroup
    )
    const inputOfficial = formatOfficialPrice(
      model,
      'input',
      tokenUnit,
      showRechargePrice
    )
    const outputPay = formatPrice(
      model,
      'output',
      tokenUnit,
      showRechargePrice,
      priceRate,
      usdExchangeRate,
      props.selectedGroup
    )
    const outputOfficial = formatOfficialPrice(
      model,
      'output',
      tokenUnit,
      showRechargePrice
    )

    priceSummary = (
      <>
        <div className='pz-pc'>
          <div className='pz-pc-k'>{t('Input')}</div>
          <div className='pz-pc-v'>
            <span>{inputPay}</span>
            <span className='pz-pc-u'> / {tokenUnitLabel}</span>
          </div>
          {inputOfficial !== inputPay && inputOfficial !== '-' && (
            <div className='pz-pc-o'>
              <span>{t('Official')} </span>
              <s>{inputOfficial}</s>
            </div>
          )}
        </div>
        <div className='pz-pc'>
          <div className='pz-pc-k'>{t('Output')}</div>
          <div className='pz-pc-v'>
            <span>{outputPay}</span>
            <span className='pz-pc-u'> / {tokenUnitLabel}</span>
          </div>
          {outputOfficial !== outputPay && outputOfficial !== '-' && (
            <div className='pz-pc-o'>
              <span>{t('Official')} </span>
              <s>{outputOfficial}</s>
            </div>
          )}
        </div>
      </>
    )

    if (props.model.cache_ratio != null) {
      const cachePay = formatPrice(
        props.model,
        'cache',
        tokenUnit,
        showRechargePrice,
        priceRate,
        usdExchangeRate,
        props.selectedGroup
      )
      const cacheWritePay =
        props.model.create_cache_ratio != null
          ? formatPrice(
              props.model,
              'create_cache',
              tokenUnit,
              showRechargePrice,
              priceRate,
              usdExchangeRate,
              props.selectedGroup
            )
          : null
      cacheLine = (
        <div className='pz-cache'>
          <span>{t('Cached')}</span>
          <span className='pz-mono'>
            {cachePay}
            <span className='pz-cache-u'> / {tokenUnitLabel}</span>
            {cacheWritePay && cacheWritePay !== '-' && (
              <span className='pz-cache-w'>
                {' '}
                · {t('Write')} {cacheWritePay}
              </span>
            )}
          </span>
        </div>
      )
    }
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
      <div className='pz-pc col-span-full'>
        <div className='pz-pc-v'>
          <span>{pay}</span>
          <span className='pz-pc-u'> / {t('request')}</span>
        </div>
        {official !== pay && official !== '-' && (
          <div className='pz-pc-o'>
            <span>{t('Official')} </span>
            <s>{official}</s>
          </div>
        )}
      </div>
    )
  }

  const isNewLaunch = isRecentModel(props.model)

  return (
    <article
      ref={cardRef}
      className={cn('pz-card', props.pinned && 'is-pinned')}
      style={paletteStyle(modelPalette(props.model))}
      data-plaza-card
      onClick={handleCardClick}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
    >
      <header className='pz-band'>
        <span className='pz-pm' aria-hidden='true'>
          {modelIcon || initial}
        </span>
        <span className='pz-pn' title={props.model.vendor_name}>
          {props.model.vendor_name || t('Other')}
        </span>
        {isNewLaunch && (
          <span
            className='ml-auto shrink-0 rounded-full bg-[#ff4f1f] px-2 py-0.5 font-mono text-[9.5px] font-extrabold tracking-wider text-white uppercase shadow-xs'
            title={t('New Launch')}
          >
            NEW
          </span>
        )}
        {props.onTogglePin && (
          <button
            type='button'
            className={cn('pz-pin', props.pinned && 'is-on')}
            aria-pressed={props.pinned}
            aria-label={
              props.pinned ? t('Remove from compare') : t('Pin to compare')
            }
            title={
              props.pinned ? t('Remove from compare') : t('Pin to compare')
            }
            onClick={(e) => {
              e.stopPropagation()
              props.onTogglePin?.(props.model.model_name || '')
            }}
          >
            <Pin className='size-3.5' aria-hidden='true' />
          </button>
        )}
        <span className='pz-sheen' aria-hidden='true' />
      </header>

      <div className='pz-cb'>
        <div className='pz-idr'>
          <h3 className='pz-id' title={props.model.model_name}>
            {props.model.model_name}
          </h3>
          <span
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
            role='presentation'
          >
            <CopyButton
              value={props.model.model_name}
              tooltip={t('Copy model name')}
              className='pz-cp size-6'
              iconClassName='size-3.5'
            />
          </span>
        </div>

        {(props.model.context_length || capabilityIcons.length > 0) && (
          <div className='pz-meta-row'>
            {props.model.context_length ? (
              <span className='pz-ctx'>
                {formatContextCompact(props.model.context_length)}
              </span>
            ) : null}
            {capabilityIcons.length > 0 && (
              <span className='pz-caps'>
                {capabilityIcons.map((cap) => (
                  <span key={cap.key} className='pz-cap' title={t(cap.title)}>
                    {cap.icon}
                  </span>
                ))}
              </span>
            )}
          </div>
        )}

        <p className='pz-desc' title={props.model.description || undefined}>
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

        <div role='group' aria-label={t('Pricing')} className='pz-price-box'>
          <div className='pz-ph'>
            <span className='pz-ph-mode'>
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
            </span>
            {activeGroup && (
              <span
                className='pz-gb'
                title={`${activeGroup.label} ${formatMultiplier(activeGroup.ratio)}`}
              >
                <span className='pz-gb-name'>{activeGroup.label}</span>
                <span className='pz-mono'>
                  {formatMultiplier(activeGroup.ratio)}
                </span>
              </span>
            )}
          </div>
          <div className='pz-pr'>{priceSummary}</div>
          {cacheLine}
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

      <footer className='pz-stub'>
        <ModelPerfBadge perf={props.perf} className='pz-perf'>
          <button
            type='button'
            className='pz-more'
            onClick={(e) => {
              e.stopPropagation()
              props.onClick(props.model.model_name || '')
            }}
          >
            {t('Details')}
            <ChevronRight aria-hidden='true' className='size-3.5' />
          </button>
        </ModelPerfBadge>
      </footer>

      <div className='pz-shade' aria-hidden='true' />
      <div className='pz-shine' aria-hidden='true' />
    </article>
  )
})
