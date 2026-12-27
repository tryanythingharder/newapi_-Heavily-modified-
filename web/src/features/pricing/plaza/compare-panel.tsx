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
import { Dialog } from '@base-ui/react/dialog'
import { ArrowRight, X } from 'lucide-react'
import { useMemo, type CSSProperties, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { FRIDGE_LAYER } from '@/components/fridge'
import {
  formatLatency,
  formatThroughput,
  formatUptimePct,
} from '@/features/performance-metrics/lib/format'
import { formatBillingCurrencyFromUSD } from '@/lib/currency'
import { getLobeIcon } from '@/lib/lobe-icon'
import { cn } from '@/lib/utils'

import { FILTER_ALL, TOKEN_UNIT_DIVISORS } from '../constants'
import { usePerfMap } from '../hooks/use-perf-map'
import { isDynamicPricingModel } from '../lib/dynamic-price'
import { parseTags } from '../lib/filters'
import { getDisplayGroupRatio, isTokenBasedModel } from '../lib/model-helpers'
import {
  calculateTokenPrice,
  formatOfficialPrice,
  formatPrice,
  formatRequestPrice,
  resolveEffectiveOfficialRequestPrice,
  resolveEffectiveOfficialTokenPrices,
  stripTrailingZeros,
} from '../lib/price'
import type { PricingModel, TokenUnit } from '../types'
import {
  formatMultiplier,
  getActiveDisplayGroup,
  modelPalette,
  paletteStyle,
} from './vendor-palette'

export const MAX_COMPARE_MODELS = 3

export interface CompareTrayProps {
  pinnedModels: PricingModel[]
  onRemove: (modelName: string) => void
  onClear: () => void
  onOpenCompare: () => void
}

/** Floating bottom compare dock matching the v7 prototype (up to 3 models). */
export function CompareTray(props: CompareTrayProps) {
  const { t } = useTranslation()
  if (props.pinnedModels.length === 0) return null

  const slots = [0, 1, 2]

  return (
    <div
      className='pz-tray'
      role='region'
      aria-label={t('Model comparison tray')}
    >
      <div className='pz-tray-l'>
        COMPARE
        <small>{t('Up to 3 models')}</small>
      </div>
      <div className='pz-tray-slots'>
        {slots.map((idx) => {
          const model = props.pinnedModels[idx]
          if (!model) {
            return (
              <div key={idx} className='pz-slot'>
                {idx === 0 ? t('Empty · pin a card') : t('Empty')}
              </div>
            )
          }
          const pal = modelPalette(model)
          const iconKey = model.icon || model.vendor_icon
          const icon = iconKey ? getLobeIcon(iconKey, 13) : null
          return (
            <div
              key={model.model_name}
              className='pz-slot is-filled'
              style={paletteStyle(pal)}
            >
              <span className='pz-slot-dot' aria-hidden='true'>
                {icon ||
                  (model.vendor_name || model.model_name)
                    .charAt(0)
                    .toUpperCase()}
              </span>
              <span className='pz-slot-id' title={model.model_name}>
                {model.model_name}
              </span>
              <button
                type='button'
                className='pz-slot-rm'
                aria-label={t('Remove {{name}}', { name: model.model_name })}
                onClick={() => props.onRemove(model.model_name)}
              >
                <X className='size-3' aria-hidden='true' />
              </button>
            </div>
          )
        })}
      </div>
      <button
        type='button'
        className='pz-tray-go'
        disabled={props.pinnedModels.length < 2}
        onClick={props.onOpenCompare}
      >
        {t('Compare')}
        <ArrowRight className='size-3.5' aria-hidden='true' />
      </button>
      <button type='button' className='pz-tray-clr' onClick={props.onClear}>
        {t('Clear')}
      </button>
    </div>
  )
}

export interface ComparePanelProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  models: PricingModel[]
  selectedGroup: string
  usableGroup: Record<string, { desc: string; ratio: number }>
  tokenUnit: TokenUnit
  showRechargePrice: boolean
  priceRate: number
  usdExchangeRate: number
  onSelectModel?: (modelName: string) => void
}

function findWinnerIndex(
  values: (number | null)[],
  mode: 'min' | 'max'
): number {
  const valid = values.filter(
    (v): v is number => v != null && Number.isFinite(v)
  )
  if (valid.length < 2) return -1
  const target = mode === 'min' ? Math.min(...valid) : Math.max(...valid)
  const matches = values.filter((v) => v === target).length
  if (matches !== 1) return -1
  return values.indexOf(target)
}

function formatContextCompact(tokens?: number): string {
  if (!tokens || tokens <= 0) return '—'
  if (tokens >= 1_000_000) {
    const val = tokens / 1_000_000
    return `${Number.isInteger(val) ? val : val.toFixed(1)}M`
  }
  return `${Math.round(tokens / 1_000)}K`
}

type CompareRow = {
  id: string
  label: string
  bestBadge?: string
  bestIdx: number
  cells: ReactNode[]
}

/** V7 SIDE BY SIDE comparison modal dialog for 2–3 pinned models. */
export function ComparePanel(props: ComparePanelProps) {
  const { t } = useTranslation()
  const modelNames = useMemo(
    () => (props.open ? props.models.map((m) => m.model_name) : []),
    [props.open, props.models]
  )
  const perfMap = usePerfMap(modelNames)

  const unitLabel = props.tokenUnit === 'K' ? '/1K' : '/1M'
  const groupLabel =
    props.selectedGroup === FILTER_ALL
      ? t('Best group per model')
      : props.usableGroup[props.selectedGroup]?.desc || props.selectedGroup

  const computed = useMemo(() => {
    const divisor = TOKEN_UNIT_DIVISORS[props.tokenUnit]
    const rateScale = props.showRechargePrice
      ? props.priceRate / props.usdExchangeRate
      : 1

    return props.models.map((model) => {
      const effectiveTokens = resolveEffectiveOfficialTokenPrices(model)
      const effectiveRequest = resolveEffectiveOfficialRequestPrice(model)
      const plainTokenBased =
        isTokenBasedModel(model) && !isDynamicPricingModel(model)
      const ratio = getDisplayGroupRatio(model, props.selectedGroup)
      const activeGroup = getActiveDisplayGroup(
        model,
        props.selectedGroup,
        props.usableGroup
      )
      const fmtPayUsd = (usd: number) =>
        formatBillingCurrencyFromUSD(usd, {
          digitsLarge: 4,
          digitsSmall: 6,
          abbreviate: false,
        })
      const fmtOffUsd = (usd: number) =>
        props.showRechargePrice
          ? `$${stripTrailingZeros(usd.toFixed(6))}`
          : fmtPayUsd(usd)

      let inputNum: number | null = null
      let outputNum: number | null = null
      let cacheNum: number | null = null
      let inputText = t('Dynamic')
      let outputText = '—'
      let officialText = '—'
      let cacheText = '—'

      if (plainTokenBased) {
        inputNum =
          (calculateTokenPrice(model, 'input', ratio) * rateScale) / divisor
        outputNum =
          (calculateTokenPrice(model, 'output', ratio) * rateScale) / divisor
        cacheNum =
          model.cache_ratio != null
            ? (calculateTokenPrice(model, 'cache', ratio) * rateScale) / divisor
            : null
        inputText = formatPrice(
          model,
          'input',
          props.tokenUnit,
          props.showRechargePrice,
          props.priceRate,
          props.usdExchangeRate,
          props.selectedGroup
        )
        outputText = formatPrice(
          model,
          'output',
          props.tokenUnit,
          props.showRechargePrice,
          props.priceRate,
          props.usdExchangeRate,
          props.selectedGroup
        )
        officialText = `${formatOfficialPrice(model, 'input', props.tokenUnit, props.showRechargePrice)} / ${formatOfficialPrice(model, 'output', props.tokenUnit, props.showRechargePrice)}`
        cacheText =
          model.cache_ratio != null
            ? formatPrice(
                model,
                'cache',
                props.tokenUnit,
                props.showRechargePrice,
                props.priceRate,
                props.usdExchangeRate,
                props.selectedGroup
              )
            : '—'
      } else if (effectiveTokens) {
        inputNum = (effectiveTokens.input * ratio * rateScale) / divisor
        outputNum = (effectiveTokens.output * ratio * rateScale) / divisor
        cacheNum =
          effectiveTokens.cacheRead != null
            ? (effectiveTokens.cacheRead * ratio * rateScale) / divisor
            : null
        inputText = fmtPayUsd(inputNum)
        outputText = fmtPayUsd(outputNum)
        officialText = `${fmtOffUsd(effectiveTokens.input / divisor)} / ${fmtOffUsd(effectiveTokens.output / divisor)}`
        cacheText = cacheNum != null ? fmtPayUsd(cacheNum) : '—'
      } else if (!isDynamicPricingModel(model) && model.model_price != null) {
        inputNum = model.model_price * ratio * rateScale
        inputText = formatRequestPrice(
          model,
          props.showRechargePrice,
          props.priceRate,
          props.usdExchangeRate,
          props.selectedGroup
        )
        officialText = formatOfficialPrice(
          model,
          'request',
          props.tokenUnit,
          props.showRechargePrice
        )
      } else if (effectiveRequest != null) {
        inputNum = effectiveRequest * ratio * rateScale
        inputText = fmtPayUsd(inputNum)
        officialText = fmtOffUsd(effectiveRequest)
      }

      const perf = perfMap.get(model.model_name)
      const latency =
        perf?.avg_latency_ms &&
        Number.isFinite(perf.avg_latency_ms) &&
        perf.avg_latency_ms > 0
          ? perf.avg_latency_ms
          : null
      const tps =
        perf?.avg_tps && Number.isFinite(perf.avg_tps) && perf.avg_tps > 0
          ? perf.avg_tps
          : null
      const successRate =
        perf?.success_rate != null && Number.isFinite(perf.success_rate)
          ? perf.success_rate
          : null

      return {
        model,
        ratio,
        activeGroup,
        inputNum,
        outputNum,
        cacheNum,
        inputText,
        outputText,
        officialText,
        cacheText,
        latency,
        tps,
        successRate,
      }
    })
  }, [
    props.models,
    props.selectedGroup,
    props.usableGroup,
    props.tokenUnit,
    props.showRechargePrice,
    props.priceRate,
    props.usdExchangeRate,
    perfMap,
    t,
  ])

  const priceRows: CompareRow[] = [
    {
      id: 'input',
      label: t('Input'),
      bestBadge: t('Lowest'),
      bestIdx: findWinnerIndex(
        computed.map((c) => c.inputNum),
        'min'
      ),
      cells: computed.map((c) => (
        <span key={c.model.model_name} className='pz-cmp-bigp'>
          {c.inputText}
        </span>
      )),
    },
    {
      id: 'output',
      label: t('Output'),
      bestBadge: t('Lowest'),
      bestIdx: findWinnerIndex(
        computed.map((c) => c.outputNum),
        'min'
      ),
      cells: computed.map((c) =>
        c.outputText === '—' ? (
          <span key={c.model.model_name} className='pz-dim'>
            —
          </span>
        ) : (
          <span key={c.model.model_name} className='pz-cmp-bigp'>
            {c.outputText}
          </span>
        )
      ),
    },
    {
      id: 'official',
      label: t('Official price'),
      bestIdx: -1,
      cells: computed.map((c) => (
        <span key={c.model.model_name} className='pz-mono'>
          {c.officialText}
        </span>
      )),
    },
    {
      id: 'cache',
      label: t('Cached'),
      bestBadge: t('Lowest'),
      bestIdx: findWinnerIndex(
        computed.map((c) => c.cacheNum),
        'min'
      ),
      cells: computed.map((c) => (
        <span key={c.model.model_name} className='pz-mono'>
          {c.cacheText}
        </span>
      )),
    },
    {
      id: 'group',
      label: t('Active group'),
      bestBadge: t('Lowest'),
      bestIdx: findWinnerIndex(
        computed.map((c) => c.ratio),
        'min'
      ),
      cells: computed.map((c) => (
        <span key={c.model.model_name}>
          {c.activeGroup ? (
            <>
              {c.activeGroup.label}{' '}
              <span className='pz-mono pz-dim'>
                {formatMultiplier(c.activeGroup.ratio)}
              </span>
            </>
          ) : (
            '—'
          )}
        </span>
      )),
    },
  ]

  const perfRows: CompareRow[] = [
    {
      id: 'latency',
      label: t('Average latency'),
      bestBadge: t('Fastest'),
      bestIdx: findWinnerIndex(
        computed.map((c) => c.latency),
        'min'
      ),
      cells: computed.map((c) => (
        <span key={c.model.model_name} className='pz-mono'>
          {c.latency != null ? formatLatency(c.latency) : '—'}
        </span>
      )),
    },
    {
      id: 'tps',
      label: 'TPS',
      bestBadge: t('Best'),
      bestIdx: findWinnerIndex(
        computed.map((c) => c.tps),
        'max'
      ),
      cells: computed.map((c) => (
        <span key={c.model.model_name} className='pz-mono'>
          {c.tps != null ? formatThroughput(c.tps) : '—'}
        </span>
      )),
    },
    {
      id: 'success',
      label: t('Success rate'),
      bestBadge: t('Best'),
      bestIdx: findWinnerIndex(
        computed.map((c) => c.successRate),
        'max'
      ),
      cells: computed.map((c) => (
        <span key={c.model.model_name} className='pz-mono'>
          {c.successRate != null ? formatUptimePct(c.successRate) : '—'}
        </span>
      )),
    },
  ]

  const capRows: CompareRow[] = [
    {
      id: 'context',
      label: t('Context'),
      bestBadge: t('Best'),
      bestIdx: findWinnerIndex(
        computed.map((c) => c.model.context_length ?? null),
        'max'
      ),
      cells: computed.map((c) => (
        <span key={c.model.model_name} className='pz-mono'>
          {formatContextCompact(c.model.context_length)}
        </span>
      )),
    },
    {
      id: 'max_out',
      label: t('Max output'),
      bestBadge: t('Best'),
      bestIdx: findWinnerIndex(
        computed.map((c) => c.model.max_output_tokens ?? null),
        'max'
      ),
      cells: computed.map((c) => (
        <span key={c.model.model_name} className='pz-mono'>
          {formatContextCompact(c.model.max_output_tokens)}
        </span>
      )),
    },
    {
      id: 'tags',
      label: t('Tags'),
      bestIdx: -1,
      cells: computed.map((c) => {
        const list = parseTags(c.model.tags)
        return (
          <span key={c.model.model_name} className='pz-cmp-tags'>
            {list.length > 0 ? list.join(' · ') : '—'}
          </span>
        )
      }),
    },
    {
      id: 'endpoints',
      label: t('Endpoints'),
      bestIdx: -1,
      cells: computed.map((c) => (
        <span key={c.model.model_name} className='pz-mono pz-cmp-tags'>
          {c.model.supported_endpoint_types?.length
            ? c.model.supported_endpoint_types.join(' · ')
            : '—'}
        </span>
      )),
    },
    {
      id: 'groups',
      label: t('Available groups'),
      bestIdx: -1,
      cells: computed.map((c) => (
        <span key={c.model.model_name} className='pz-cmp-tags'>
          {c.model.enable_groups?.length
            ? c.model.enable_groups
                .map(
                  (g) =>
                    `${props.usableGroup[g]?.desc || g} ${formatMultiplier(c.model.group_ratio?.[g] ?? 1)}`
                )
                .join(' · ')
            : '—'}
        </span>
      )),
    },
  ]

  const renderSection = (title: string, rows: CompareRow[]) => (
    <>
      <div className='pz-cmp-sec'>{title}</div>
      {rows.map((row) => (
        <div key={row.id} className='contents'>
          <div className='pz-cmp-rl'>{row.label}</div>
          {row.cells.map((cell, idx) => {
            const isBest = row.bestIdx === idx
            const modelKey = props.models[idx]?.model_name ?? String(idx)
            return (
              <div
                key={`${row.id}-${modelKey}`}
                className={cn('pz-cmp-cell', isBest && 'is-best')}
                data-best-label={isBest ? row.bestBadge : undefined}
              >
                {cell}
              </div>
            )
          })}
        </div>
      ))}
    </>
  )

  return (
    <Dialog.Root open={props.open} onOpenChange={props.onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className={cn(FRIDGE_LAYER, 'pz-scrim')} />
        <Dialog.Popup className={cn(FRIDGE_LAYER, 'pz-layer pz-cmp')}>
          <div className='pz-cmp-hd'>
            <Dialog.Title className='pz-cmp-title'>
              SIDE BY <em>SIDE</em>
            </Dialog.Title>
            <Dialog.Description className='pz-cmp-sub'>
              {t(
                '{{count}} models · Prices update with group & unit · Highlight = best in row',
                { count: props.models.length }
              )}
            </Dialog.Description>
            <div className='pz-sp' />
            <Dialog.Close className='pz-stk'>
              {t('Close')} <kbd className='pz-kbd'>Esc</kbd>
            </Dialog.Close>
          </div>

          <div className='pz-cmp-body'>
            <div
              className='pz-cgrid'
              style={{ '--n': props.models.length } as CSSProperties}
            >
              <div />
              {props.models.map((model) => {
                const pal = modelPalette(model)
                return (
                  <button
                    key={model.model_name}
                    type='button'
                    className='pz-cmp-mhd'
                    style={paletteStyle(pal)}
                    onClick={() => {
                      props.onOpenChange(false)
                      props.onSelectModel?.(model.model_name)
                    }}
                  >
                    <i>{model.vendor_name || t('Other')}</i>
                    <b title={model.model_name}>{model.model_name}</b>
                    <span>
                      {model.context_length
                        ? `${t('Context')} ${formatContextCompact(model.context_length)}`
                        : model.supported_endpoint_types
                            ?.slice(0, 2)
                            .join(' · ') || t('Model details')}
                    </span>
                  </button>
                )
              })}

              {renderSection(
                `${t('Pricing')} · ${groupLabel} · ${unitLabel}`,
                priceRows
              )}
              {renderSection(
                `${t('Performance')} · ${t('Last 24h')}`,
                perfRows
              )}
              {renderSection(t('Capabilities & access'), capRows)}
            </div>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
