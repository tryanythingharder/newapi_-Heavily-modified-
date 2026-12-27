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
import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router'
import {
  ArrowLeft,
  Calculator,
  CalendarClock,
  FileText,
  Layers,
  Maximize2,
  Pin,
  Play,
  Sparkles,
} from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { StaticDataTable } from '@/components/data-table'
import { sideDrawerContentClassName } from '@/components/drawer-layout'
import { FRIDGE_LAYER } from '@/components/fridge'
import { GroupBadge } from '@/components/group-badge'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { PluginIcon } from '@/features/task-plugins/components/plugin-icon'
import { formatBillingCurrencyFromUSD } from '@/lib/currency'
import { getLobeIcon } from '@/lib/lobe-icon'
import { cn } from '@/lib/utils'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { DEFAULT_TOKEN_UNIT } from '../constants'
import { useBillingTime } from '../hooks/use-billing-time'
import { usePricingData } from '../hooks/use-pricing-data'
import type { ParsedTaskTier, ParsedTier } from '../lib/billing-expr'
import { formatBillingCondition } from '../lib/billing-expression/condition-display'
import { getTierCachePricingMode } from '../lib/cache-pricing'
import {
  formatTaskUsageUnitPrice,
  getDynamicPriceEntries,
  getDynamicPriceUnitLabelKey,
  getDynamicPricingSummary,
  getDynamicPricingTiers,
  getTaskUsageQuantityUnitLabelKey,
  isDynamicPricingModel,
  isUnconfiguredTaskUsageModel,
  type DynamicPriceEntry,
} from '../lib/dynamic-price'
import { parseTags } from '../lib/filters'
import { getAvailableGroups, isTokenBasedModel } from '../lib/model-helpers'
import {
  withBasePricing,
  withOrdinaryPricing,
  withPluginPricing,
} from '../lib/plugin-pricing'
import {
  calculateTokenPrice,
  formatFixedPrice,
  formatGroupPrice,
  formatOfficialPrice,
  resolveEffectiveOfficialRequestPrice,
  resolveEffectiveOfficialTokenPrices,
} from '../lib/price'
import {
  evaluateTaskUsageExamples,
  getTaskEnumFields,
  getTaskNumberFields,
} from '../lib/task-expr'
import { getTaskPricingDisplayTiers } from '../lib/task-matrix-display'
import {
  hasSimpleTaskPricing,
  taskPriceLabel,
  taskUsageUnitLabel,
  taskTierConditions,
  taskThresholdNotes,
  pricingDisplayFallbackKey,
} from '../lib/task-price-display'
import { PlazaShell } from '../plaza/plaza-shell'
import {
  formatMultiplier,
  getActiveDisplayGroup,
  modelPalette,
  paletteStyle,
} from '../plaza/vendor-palette'
import type {
  ModelCapability,
  PriceType,
  PricingModel,
  TokenUnit,
} from '../types'
import { DynamicPricingBreakdown } from './dynamic-pricing-breakdown'
import { ModelBillingModeBadge } from './model-billing-mode-badge'
import { ModelDetailsApi } from './model-details-api'
import { ModelDetailsPerformance } from './model-details-performance'

// ----------------------------------------------------------------------------
// Local UI helpers
// ----------------------------------------------------------------------------

function SectionTitle(props: { children: ReactNode; aside?: ReactNode }) {
  return (
    <h5 className='pz-sec-h'>
      <span>{props.children}</span>
      {props.aside && <span className='pz-sec-aside'>{props.aside}</span>}
    </h5>
  )
}

function DynamicPriceEntryLabel(props: { entry: DynamicPriceEntry }) {
  const { t, i18n } = useTranslation()
  if (props.entry.labelKind === 'schema') {
    return (
      <span className='break-words whitespace-normal'>
        {taskPriceLabel(
          props.entry.description,
          props.entry.shortLabel,
          i18n.language
        )}
      </span>
    )
  }
  return t(props.entry.shortLabel)
}

function UnconfiguredTaskPricingNotice(props: { model: PricingModel }) {
  const { t, i18n } = useTranslation()
  const numberFields = getTaskNumberFields(props.model.billing_usage_schema)
  const enumFields = getTaskEnumFields(props.model.billing_usage_schema)

  return (
    <div className='bg-muted/20 flex flex-col gap-3 rounded-lg border p-3'>
      <p className='text-muted-foreground text-sm'>
        {t(
          'This model is billed by usage, but the administrator has not configured its pricing yet.'
        )}
      </p>
      {numberFields.length + enumFields.length > 0 ? (
        <dl className='grid gap-2 sm:grid-cols-2'>
          {numberFields.map(([field, definition]) => (
            <div
              key={field}
              className='flex items-baseline justify-between gap-3'
            >
              <dt className='text-sm'>
                {taskPriceLabel(definition.description, field, i18n.language)}
              </dt>
              <dd className='text-muted-foreground text-xs'>
                {taskUsageUnitLabel(
                  definition,
                  i18n.language,
                  t(getTaskUsageQuantityUnitLabelKey(definition.unit))
                )}
              </dd>
            </div>
          ))}
          {enumFields.map(([field, definition]) => (
            <div
              key={field}
              className='flex items-baseline justify-between gap-3'
            >
              <dt className='text-sm'>
                <code>{field}</code>
              </dt>
              <dd className='text-muted-foreground text-right text-xs'>
                {(definition.enum ?? []).join(', ')}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  )
}

const CAPABILITY_LABEL_KEYS: Record<ModelCapability, string> = {
  function_calling: 'Function calling',
  streaming: 'Streaming',
  vision: 'Vision',
  json_mode: 'JSON mode',
  structured_output: 'Structured output',
  reasoning: 'Reasoning',
  tools: 'Tools',
  system_prompt: 'System prompt',
  web_search: 'Web search',
  code_interpreter: 'Code interpreter',
  caching: 'Prompt caching',
  embeddings: 'Embeddings',
}

const MODALITY_LABEL_KEYS: Record<string, string> = {
  text: 'Text',
  image: 'Image',
  audio: 'Audio',
  video: 'Video',
  file: 'File',
}

const TOKEN_FORMAT = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: 1,
})
const MODEL_DETAILS_SKELETON_KEYS = ['first', 'second', 'third', 'fourth']

function formatCatalogTokenCount(tokens: number): string {
  if (!Number.isFinite(tokens) || tokens <= 0) return ''
  if (tokens >= 1_000_000) {
    return `${TOKEN_FORMAT.format(tokens / 1_000_000)}M`
  }
  if (tokens >= 1_000) {
    return `${TOKEN_FORMAT.format(tokens / 1_000)}K`
  }
  return TOKEN_FORMAT.format(tokens)
}

function formatCatalogYearMonth(value?: string): string {
  if (!value) return ''
  const [yearStr, monthStr] = value.split('-')
  const year = Number(yearStr)
  const month = Number(monthStr)
  if (!Number.isFinite(year) || !Number.isFinite(month)) return value
  const date = new Date(Date.UTC(year, month - 1, 1))
  return date.toLocaleString(undefined, { year: 'numeric', month: 'short' })
}

function normalizeCatalogItems(items?: readonly string[]): string[] {
  if (!items) return []
  return items.filter((item) => item.trim().length > 0)
}

function CatalogPillList(props: { items: string[] }) {
  return (
    <div className='flex min-w-0 flex-wrap gap-1.5'>
      {props.items.map((item) => (
        <span
          key={item}
          className='bg-muted text-muted-foreground rounded-md px-2 py-1 text-xs font-medium'
        >
          {item}
        </span>
      ))}
    </div>
  )
}

function CatalogTextValue(props: { children: React.ReactNode }) {
  return (
    <span className='text-foreground min-w-0 truncate text-sm font-semibold'>
      {props.children}
    </span>
  )
}

function ModalityLabels(props: { items: string[] }) {
  const { t } = useTranslation()
  if (props.items.length === 0) return null

  return (
    <span className='inline-flex items-center gap-1 align-middle'>
      {props.items.map((item) => (
        <span key={item} className='font-medium'>
          {t(MODALITY_LABEL_KEYS[item] ?? item)}
        </span>
      ))}
    </span>
  )
}

function ModelBackendQuickStats(props: { model: PricingModel }) {
  const { t } = useTranslation()
  const model = props.model
  const inputModalities = normalizeCatalogItems(model.input_modalities)
  const outputModalities = normalizeCatalogItems(model.output_modalities)
  const contextLength = model.context_length ?? 0
  const maxOutput = model.max_output_tokens ?? 0
  const knowledgeCutoff = formatCatalogYearMonth(model.knowledge_cutoff)
  const releaseDate = formatCatalogYearMonth(model.release_date)

  const stats: {
    key: string
    icon: React.ComponentType<{ className?: string }>
    label: string
    value: React.ReactNode
    hint?: string
  }[] = []

  if (contextLength > 0) {
    stats.push({
      key: 'context',
      icon: Layers,
      label: t('Context'),
      value: formatCatalogTokenCount(contextLength),
      hint: t('Maximum input window'),
    })
  }

  if (maxOutput > 0) {
    stats.push({
      key: 'max-output',
      icon: Maximize2,
      label: t('Max output'),
      value: formatCatalogTokenCount(maxOutput),
      hint: t('Maximum tokens per response'),
    })
  }

  if (inputModalities.length > 0 || outputModalities.length > 0) {
    stats.push({
      key: 'modalities',
      icon: FileText,
      label: t('Modalities'),
      value: (
        <span className='inline-flex items-center gap-1'>
          <ModalityLabels items={inputModalities} />
          {inputModalities.length > 0 && outputModalities.length > 0 && (
            <span className='text-muted-foreground/40'>→</span>
          )}
          <ModalityLabels items={outputModalities} />
        </span>
      ),
    })
  }

  if (knowledgeCutoff) {
    stats.push({
      key: 'knowledge',
      icon: Sparkles,
      label: t('Knowledge cutoff'),
      value: knowledgeCutoff,
    })
  }

  if (releaseDate) {
    stats.push({
      key: 'release',
      icon: CalendarClock,
      label: t('Released'),
      value: releaseDate,
    })
  }

  if (stats.length === 0) return null

  return (
    <div className='bg-muted/20 grid grid-cols-2 gap-px overflow-hidden rounded-lg border @md/details:grid-cols-3 @2xl/details:grid-cols-5'>
      {stats.map((stat) => {
        const Icon = stat.icon
        return (
          <div
            key={stat.key}
            className='bg-background flex min-w-0 flex-col gap-0.5 px-3 py-2.5'
          >
            <span className='text-muted-foreground inline-flex min-w-0 items-center gap-1 text-[10px] font-medium tracking-wider uppercase'>
              <Icon className='size-3 shrink-0' />
              <span className='truncate'>{stat.label}</span>
            </span>
            <span className='text-foreground truncate text-sm font-semibold tabular-nums'>
              {stat.value}
            </span>
            {stat.hint && (
              <span className='text-muted-foreground/60 truncate text-[10px]'>
                {stat.hint}
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
}

function ModelBackendSignalsSection(props: { model: PricingModel }) {
  const { t } = useTranslation()
  const capabilities = normalizeCatalogItems(props.model.capabilities)
  const inputModalities = normalizeCatalogItems(props.model.input_modalities)
  const outputModalities = normalizeCatalogItems(props.model.output_modalities)

  if (
    capabilities.length === 0 &&
    inputModalities.length === 0 &&
    outputModalities.length === 0
  ) {
    return null
  }

  return (
    <section>
      <SectionTitle>
        {t('Capabilities')} / {t('Supported modalities')}
      </SectionTitle>
      <div className='grid gap-3 rounded-xl border p-3 @2xl/details:grid-cols-[minmax(0,1.5fr)_minmax(260px,1fr)]'>
        {capabilities.length > 0 ? (
          <CatalogPillList
            items={capabilities.map((capability) =>
              t(
                CAPABILITY_LABEL_KEYS[capability as ModelCapability] ??
                  capability
              )
            )}
          />
        ) : (
          <div />
        )}
        {(inputModalities.length > 0 || outputModalities.length > 0) && (
          <div className='grid gap-2 sm:grid-cols-2'>
            {inputModalities.length > 0 && (
              <div className='flex items-center justify-between gap-3 rounded-lg border px-3 py-2'>
                <span className='text-muted-foreground text-xs font-medium'>
                  {t('Input')}
                </span>
                <CatalogTextValue>
                  <ModalityLabels items={inputModalities} />
                </CatalogTextValue>
              </div>
            )}
            {outputModalities.length > 0 && (
              <div className='flex items-center justify-between gap-3 rounded-lg border px-3 py-2'>
                <span className='text-muted-foreground text-xs font-medium'>
                  {t('Output')}
                </span>
                <CatalogTextValue>
                  <ModalityLabels items={outputModalities} />
                </CatalogTextValue>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  )
}

function ModelBackendProviderSection(props: { model: PricingModel }) {
  const { t } = useTranslation()
  const model = props.model
  const endpoints = normalizeCatalogItems(model.supported_endpoint_types)
  const capabilities = normalizeCatalogItems(model.capabilities)
  const tags = parseTags(model.tags)
  const rows: {
    key: string
    label: string
    value: ReactNode
    mono?: boolean
  }[] = []

  rows.push({
    key: 'provider',
    label: t('Provider'),
    value: model.vendor_name || t('Other'),
  })
  rows.push({
    key: 'type',
    label: t('Type'),
    value: <ModelBillingModeBadge model={model} appearance='caption' />,
  })
  if (model.context_length) {
    rows.push({
      key: 'context',
      label: t('Context'),
      value: formatCatalogTokenCount(model.context_length),
      mono: true,
    })
  }
  if (model.max_output_tokens) {
    rows.push({
      key: 'max_output',
      label: t('Max output'),
      value: formatCatalogTokenCount(model.max_output_tokens),
      mono: true,
    })
  }
  if (endpoints.length > 0) {
    rows.push({
      key: 'endpoints',
      label: t('Endpoints'),
      value: endpoints.join(' / '),
      mono: true,
    })
  }
  if (capabilities.length > 0 || tags.length > 0) {
    const labels =
      capabilities.length > 0
        ? capabilities.map((c) =>
            t(CAPABILITY_LABEL_KEYS[c as ModelCapability] ?? c)
          )
        : tags
    rows.push({
      key: 'capabilities',
      label: t('Capabilities'),
      value: labels.join(' · '),
    })
  }
  if (model.parameter_count) {
    rows.push({
      key: 'parameters',
      label: t('Parameters'),
      value: model.parameter_count,
      mono: true,
    })
  }
  rows.push({
    key: 'failed',
    label: t('Failed requests'),
    value: `${t('Failed requests are free')} · ${t('Automatic route switching')}`,
  })

  return (
    <section className='pz-sec'>
      <SectionTitle aside='INFO'>{t('Model info')}</SectionTitle>
      <div className='pz-info'>
        {rows.map((row) => (
          <div key={row.key}>
            <i>{row.label}</i>
            <span className={row.mono ? 'pz-mono' : undefined}>
              {row.value}
            </span>
          </div>
        ))}
      </div>
    </section>
  )
}

function ModelBackendDetailsSection(props: { model: PricingModel }) {
  return (
    <>
      <ModelBackendQuickStats model={props.model} />
      <ModelBackendSignalsSection model={props.model} />
      <ModelBackendProviderSection model={props.model} />
    </>
  )
}

// ----------------------------------------------------------------------------
// Model header (always visible above the detail sections)
// ----------------------------------------------------------------------------

function ModelHeader(props: {
  model: PricingModel
  activeGroupLabel?: string
  pinned?: boolean
  onTogglePin?: (modelName: string) => void
  onClose?: () => void
  tabsSlot?: ReactNode
}) {
  const { t } = useTranslation()
  const model = props.model
  const modelIconKey = model.icon || model.vendor_icon
  const modelIcon = modelIconKey ? getLobeIcon(modelIconKey, 16) : null
  const description = model.description || model.vendor_description || null
  const endpoints = model.supported_endpoint_types ?? []
  const contextLength = model.context_length
  const maxOutput = model.max_output_tokens

  return (
    <header className='pz-dh' style={paletteStyle(modelPalette(model))}>
      <div className='pz-dh-big' aria-hidden='true'>
        {model.vendor_name || model.model_name}
      </div>

      <div className='pz-dh-top'>
        <span className='pz-dh-pm' aria-hidden='true'>
          {modelIcon ||
            (model.vendor_name || model.model_name).charAt(0).toUpperCase()}
        </span>
        <span className='pz-dh-pn'>{model.vendor_name || t('Other')}</span>

        <div className='pz-dh-x'>
          {props.onTogglePin && (
            <button
              type='button'
              className={cn('pz-dbtn', props.pinned && 'is-on')}
              aria-pressed={props.pinned}
              onClick={() => props.onTogglePin?.(model.model_name)}
            >
              <Pin className='size-3.5' aria-hidden='true' />
              <span>
                {props.pinned ? t('In compare') : t('Pin to compare')}
              </span>
            </button>
          )}
          {props.onClose && (
            <button
              type='button'
              className='pz-dbtn'
              onClick={props.onClose}
              aria-label={t('Close')}
            >
              <span>{t('Close')}</span>
              <kbd className='pz-dh-kbd'>Esc</kbd>
            </button>
          )}
        </div>
      </div>

      <div className='pz-dh-mid'>
        <h1>{model.model_name}</h1>
        <CopyButton
          value={model.model_name || ''}
          className='pz-dh-copy size-7'
          iconClassName='size-4'
          tooltip={t('Copy model name')}
          successTooltip={t('Copied!')}
          aria-label={t('Copy model name')}
        />
      </div>

      {description && <p className='pz-dh-desc'>{description}</p>}

      <div className='pz-dh-chips'>
        <span className='pz-dh-chip'>
          <ModelBillingModeBadge model={model} appearance='caption' />
        </span>
        {contextLength ? (
          <span className='pz-dh-chip'>
            {t('Context')} {formatCatalogTokenCount(contextLength)}
          </span>
        ) : null}
        {maxOutput ? (
          <span className='pz-dh-chip'>
            {t('Max output')} {formatCatalogTokenCount(maxOutput)}
          </span>
        ) : null}
        {endpoints.length > 0 && (
          <span className='pz-dh-chip'>{endpoints.join(' / ')}</span>
        )}
        {props.activeGroupLabel && (
          <span className='pz-dh-chip'>{props.activeGroupLabel}</span>
        )}
      </div>

      {props.tabsSlot}
    </header>
  )
}

// ----------------------------------------------------------------------------
// Base price card (used in the Overview tab)
// ----------------------------------------------------------------------------

function PriceSection(props: {
  model: PricingModel
  priceRate: number
  usdExchangeRate: number
  tokenUnit: TokenUnit
  showRechargePrice: boolean
  activeGroup?: { key: string; label: string; ratio: number } | null
}) {
  const { t, i18n } = useTranslation()
  const isTokenBased = isTokenBasedModel(props.model)
  const tokenUnitLabel = props.tokenUnit === 'K' ? '1K' : '1M'
  const activeRatio = props.activeGroup?.ratio ?? 1
  const activeGroupKey = '_active'
  const activeGroupRatioMap = { [activeGroupKey]: activeRatio }
  const currency = useSystemConfigStore((state) => state.config.currency)
  const billingTime = useBillingTime(props.model.billing_expr)
  const dynamicSummary = useMemo(
    () =>
      getDynamicPricingSummary(props.model, {
        now: billingTime === undefined ? undefined : new Date(billingTime),
        tokenUnit: props.tokenUnit,
        showRechargePrice: props.showRechargePrice,
        priceRate: props.priceRate,
        usdExchangeRate: props.usdExchangeRate,
        groupRatioMultiplier: 1,
      }),
    // Currency is read indirectly by the price formatter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      props.model,
      props.tokenUnit,
      props.showRechargePrice,
      props.priceRate,
      props.usdExchangeRate,
      billingTime,
      currency,
    ]
  )

  const extraMediaPriceTypes: {
    label: string
    type: PriceType
    available: boolean
  }[] = [
    {
      label: t('Image input'),
      type: 'image',
      available: props.model.image_ratio != null,
    },
    {
      label: t('Audio input'),
      type: 'audio_input',
      available: props.model.audio_ratio != null,
    },
    {
      label: t('Audio output'),
      type: 'audio_output',
      available:
        props.model.audio_ratio != null &&
        props.model.audio_completion_ratio != null,
    },
  ]

  if (dynamicSummary) {
    // 只按次计费的任务模型没有按量单价，基础价格要显示每次请求价，
    // 否则会退化成「动态定价」而看不到金额。
    const summaryEntries =
      dynamicSummary.primaryEntries.length > 0
        ? dynamicSummary.primaryEntries
        : dynamicSummary.secondaryEntries.filter(
            (entry) => entry.unit === 'request'
          )
    if (dynamicSummary.isSpecialExpression) {
      return (
        <section>
          <SectionTitle>{t('Base Price')}</SectionTitle>
          <div className='rounded-lg border border-amber-200/70 bg-amber-50/70 p-3 dark:border-amber-500/20 dark:bg-amber-500/10'>
            <div className='text-sm font-medium text-amber-800 dark:text-amber-200'>
              {t('Special billing expression')}
            </div>
            <p className='text-muted-foreground mt-1 text-xs'>
              {t(
                pricingDisplayFallbackKey(
                  dynamicSummary.rawExpression,
                  props.model.billing_usage_schema
                )
              )}
            </p>
            <div className='mt-3'>
              <div className='text-muted-foreground mb-1 text-[10px] font-medium tracking-wider uppercase'>
                {t('Raw expression')}
              </div>
              <code className='text-muted-foreground bg-background/80 block max-h-28 overflow-auto rounded-md border px-2 py-1.5 font-mono text-xs break-all'>
                {dynamicSummary.rawExpression}
              </code>
            </div>
          </div>
        </section>
      )
    }

    return (
      <section>
        <SectionTitle>{t('Base Price')}</SectionTitle>
        {dynamicSummary.providerCount && (
          <p className='text-muted-foreground mb-2 text-xs'>
            {t('{{count}} providers', { count: dynamicSummary.providerCount })}
            {dynamicSummary.hasUnconfiguredProviders &&
              ` · ${t('Not configured for some providers')}`}
          </p>
        )}
        {dynamicSummary.isMixedBilling && (
          <p className='text-muted-foreground mb-2 text-xs'>
            {t('Token or per-call pricing')}
          </p>
        )}
        {summaryEntries.length > 0 ? (
          <div
            className={cn(
              'grid gap-2',
              summaryEntries.length > 1 && 'grid-cols-2'
            )}
          >
            {summaryEntries.map((entry) => {
              const unitLabelKey = getDynamicPriceUnitLabelKey(entry)
              const unitLabel = taskUsageUnitLabel(
                entry,
                i18n.language,
                unitLabelKey ? t(unitLabelKey) : tokenUnitLabel
              )
              return (
                <div
                  key={entry.key}
                  className='bg-muted/20 rounded-lg border p-3'
                >
                  <div className='text-muted-foreground text-xs'>
                    <DynamicPriceEntryLabel entry={entry} />
                  </div>
                  <div className='pz-dt-big text-foreground mt-1 font-mono text-base font-semibold tabular-nums'>
                    {entry.formattedRange ?? entry.formatted}
                    <span className='text-muted-foreground/40 ml-1 text-xs font-normal'>
                      / {unitLabel}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <p className='text-muted-foreground text-sm'>
            {dynamicSummary.hasUnconfiguredProviders
              ? t('Not configured')
              : t('Dynamic Pricing')}
          </p>
        )}
        {dynamicSummary.secondaryEntries.length > 0 && (
          <div className='bg-muted/20 mt-3 rounded-lg border px-3 py-2.5'>
            <div className='space-y-1.5'>
              {dynamicSummary.secondaryEntries.map((entry) => {
                const unitLabelKey = getDynamicPriceUnitLabelKey(entry)
                const unitLabel = taskUsageUnitLabel(
                  entry,
                  i18n.language,
                  unitLabelKey ? t(unitLabelKey) : tokenUnitLabel
                )
                return (
                  <div
                    key={entry.key}
                    className='flex items-baseline justify-between gap-4'
                  >
                    <span className='text-muted-foreground/70 text-sm'>
                      <DynamicPriceEntryLabel entry={entry} />
                    </span>
                    <span className='text-muted-foreground font-mono text-sm tabular-nums'>
                      {entry.formattedRange ?? entry.formatted}
                      <span className='text-muted-foreground/40 ml-1 text-xs font-normal'>
                        / {unitLabel}
                      </span>
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </section>
    )
  }

  if (isUnconfiguredTaskUsageModel(props.model)) {
    return (
      <section>
        <SectionTitle>{t('Base Price')}</SectionTitle>
        <UnconfiguredTaskPricingNotice model={props.model} />
      </section>
    )
  }

  if (!isTokenBased) {
    const pay = formatFixedPrice(
      props.model,
      activeGroupKey,
      props.showRechargePrice,
      props.priceRate,
      props.usdExchangeRate,
      activeGroupRatioMap
    )
    const official = formatOfficialPrice(
      props.model,
      'request',
      props.tokenUnit,
      props.showRechargePrice
    )
    return (
      <section className='pz-sec'>
        <SectionTitle
          aside={
            props.activeGroup
              ? `${props.activeGroup.label} ${formatMultiplier(props.activeGroup.ratio)}`
              : undefined
          }
        >
          {t('Base Price')}
        </SectionTitle>
        <div className='pz-pbig is-single'>
          <div>
            <i>{t('Per request')}</i>
            <b>{pay}</b>
            {official !== pay && official !== '-' && <s>{official}</s>}
          </div>
        </div>
      </section>
    )
  }

  const extraMedia = extraMediaPriceTypes.filter((p) => p.available)
  const priceFor = (type: PriceType) =>
    formatGroupPrice(
      props.model,
      activeGroupKey,
      type,
      props.tokenUnit,
      props.showRechargePrice,
      props.priceRate,
      props.usdExchangeRate,
      activeGroupRatioMap
    )
  const officialFor = (type: PriceType) =>
    formatOfficialPrice(
      props.model,
      type,
      props.tokenUnit,
      props.showRechargePrice
    )

  const gridItems: {
    key: PriceType
    label: string
    available: boolean
    emptyNote: string
  }[] = [
    { key: 'input', label: t('Input'), available: true, emptyNote: '—' },
    { key: 'output', label: t('Output'), available: true, emptyNote: '—' },
    {
      key: 'cache',
      label: t('Cached input'),
      available: props.model.cache_ratio != null,
      emptyNote: t('Not supported'),
    },
    {
      key: 'create_cache',
      label: t('Cache write'),
      available: props.model.create_cache_ratio != null,
      emptyNote: props.model.cache_ratio != null ? t('No extra charge') : '—',
    },
  ]

  return (
    <section className='pz-sec'>
      <SectionTitle aside={t('Per {{unit}} tokens', { unit: tokenUnitLabel })}>
        {t('Base Price')}
        {props.activeGroup
          ? ` · ${props.activeGroup.label} ${formatMultiplier(props.activeGroup.ratio)}`
          : ''}
      </SectionTitle>
      <div className='pz-pbig'>
        {gridItems.map((item) => {
          const pay = item.available ? priceFor(item.key) : '—'
          const official = item.available ? officialFor(item.key) : null
          return (
            <div key={item.key}>
              <i>{item.label}</i>
              <b className={!item.available ? 'is-muted' : undefined}>{pay}</b>
              {item.available &&
              official &&
              official !== pay &&
              official !== '-' ? (
                <s>{official}</s>
              ) : (
                <span className='pz-pbig-sub'>
                  {item.available ? t('Official') : item.emptyNote}
                </span>
              )}
            </div>
          )
        })}
      </div>
      {extraMedia.length > 0 && (
        <div className='pz-info mt-3'>
          {extraMedia.map((item) => (
            <div key={item.type}>
              <i>{item.label}</i>
              <span className='pz-mono'>
                {priceFor(item.type)} / {tokenUnitLabel}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

// ----------------------------------------------------------------------------
// Auto group chain (used inside group pricing section)
// ----------------------------------------------------------------------------

function AutoGroupChain(props: { model: PricingModel; autoGroups: string[] }) {
  const { t } = useTranslation()
  const modelEnableGroups = Array.isArray(props.model.enable_groups)
    ? props.model.enable_groups
    : []
  const autoChain = props.autoGroups.filter((g) =>
    modelEnableGroups.includes(g)
  )

  if (autoChain.length === 0) return null

  return (
    <div className='text-muted-foreground mb-3 flex flex-wrap items-center gap-1 text-xs'>
      <span className='font-medium'>{t('Auto Group Chain')}</span>
      <span className='text-muted-foreground/40'>→</span>
      {autoChain.map((g, idx) => (
        <span key={g} className='flex items-center gap-1'>
          <GroupBadge group={g} size='sm' />
          {idx < autoChain.length - 1 && (
            <span className='text-muted-foreground/40'>→</span>
          )}
        </span>
      ))}
    </div>
  )
}

type DynamicPriceOptions = Parameters<typeof getDynamicPriceEntries>[1]
type DynamicPricingTier = ReturnType<typeof getDynamicPricingTiers>[number]
type DynamicFormattedPricesByTier = Map<DynamicPricingTier, Map<string, string>>

function getDynamicPriceFields(
  tiers: DynamicPricingTier[],
  options: DynamicPriceOptions
) {
  const cachePricingMode = getTierCachePricingMode(
    tiers.filter((tier): tier is ParsedTier => !('unitPrices' in tier)),
    options.modelName
  )
  return [
    ...new Map(
      tiers
        .flatMap((tier) =>
          getDynamicPriceEntries(tier, {
            ...options,
            cachePricingMode,
          })
        )
        .map((entry) => [entry.field, entry])
    ).values(),
  ]
}

function getDynamicFormattedPricesByTier(
  tiers: DynamicPricingTier[],
  options: DynamicPriceOptions
): DynamicFormattedPricesByTier {
  return new Map(
    tiers.map((tier) => [
      tier,
      new Map(
        getDynamicPriceEntries(tier, options).map((entry) => [
          entry.field,
          entry.formatted,
        ])
      ),
    ])
  )
}

// ----------------------------------------------------------------------------
// Group pricing table
// ----------------------------------------------------------------------------

type GroupPricingSectionProps = {
  model: PricingModel
  groupRatio: Record<string, number>
  usableGroup: Record<string, { desc: string; ratio: number }>
  autoGroups: string[]
  priceRate: number
  usdExchangeRate: number
  tokenUnit: TokenUnit
  showRechargePrice?: boolean
  activeGroupKey?: string
}

// Plugin keys cannot start with an underscore, so this tab value is free.
const ORDINARY_PRICING_TAB = '__model__'

function GroupPricingSection(props: GroupPricingSectionProps) {
  const { t } = useTranslation()
  const variants = props.model.billing_plugin_variants
  if (!variants?.length) {
    return <ProviderGroupPricingSection {...props} />
  }
  const ordinary = props.model.ordinary_pricing
  return (
    <section>
      <SectionTitle>{t('Pricing by Group')}</SectionTitle>
      <Tabs
        key={props.model.model_name}
        defaultValue={ordinary ? ORDINARY_PRICING_TAB : variants[0].plugin_key}
      >
        <TabsList
          aria-label={t('Provider')}
          className='max-w-full flex-wrap justify-start group-data-horizontal/tabs:h-auto'
        >
          {ordinary && (
            <TabsTrigger value={ORDINARY_PRICING_TAB}>
              {t('Default price')}
            </TabsTrigger>
          )}
          {variants.map((variant) => (
            <TabsTrigger
              key={variant.plugin_key}
              value={variant.plugin_key}
              className='max-w-full min-w-0'
            >
              <PluginIcon
                plugin={{
                  key: variant.plugin_key,
                  name: variant.plugin_name,
                  icon: variant.icon,
                }}
                size={16}
              />
              <span className='truncate' title={variant.plugin_name}>
                {variant.plugin_name}
              </span>
            </TabsTrigger>
          ))}
        </TabsList>
        {ordinary && (
          <TabsContent value={ORDINARY_PRICING_TAB}>
            <ProviderGroupPricingSection
              {...props}
              model={withOrdinaryPricing(props.model)}
              hideTitle
            />
          </TabsContent>
        )}
        {variants.map((variant) => (
          <TabsContent key={variant.plugin_key} value={variant.plugin_key}>
            {variant.billing_expr || variant.billing_mode === 'ratio' ? (
              <ProviderGroupPricingSection
                {...props}
                model={withPluginPricing(props.model, variant)}
                hideTitle
              />
            ) : (
              <UnconfiguredTaskPricingNotice
                model={withPluginPricing(props.model, variant)}
              />
            )}
          </TabsContent>
        ))}
      </Tabs>
    </section>
  )
}

function ProviderGroupPricingSection(
  props: GroupPricingSectionProps & { hideTitle?: boolean }
) {
  const { t, i18n } = useTranslation()
  const showRechargePrice = props.showRechargePrice ?? false

  const availableGroups = useMemo(
    () => getAvailableGroups(props.model, props.usableGroup || {}),
    [props.model, props.usableGroup]
  )

  const isTokenBased = isTokenBasedModel(props.model)
  const tokenUnitLabel = props.tokenUnit === 'K' ? '1K' : '1M'

  const extraPriceTypes = useMemo(() => {
    const types: { label: string; type: PriceType }[] = []
    if (props.model.cache_ratio != null) {
      types.push({ label: t('Cache'), type: 'cache' })
    }
    if (props.model.create_cache_ratio != null) {
      types.push({ label: t('Cache Write'), type: 'create_cache' })
    }
    if (props.model.image_ratio != null) {
      types.push({ label: t('Image'), type: 'image' })
    }
    if (props.model.audio_ratio != null) {
      types.push({ label: t('Audio In'), type: 'audio_input' })
    }
    if (
      props.model.audio_ratio != null &&
      props.model.audio_completion_ratio != null
    ) {
      types.push({ label: t('Audio Out'), type: 'audio_output' })
    }
    return types
  }, [props.model, t])

  if (availableGroups.length === 0) {
    return (
      <section>
        {!props.hideTitle && (
          <SectionTitle>{t('Pricing by Group')}</SectionTitle>
        )}
        <AutoGroupChain model={props.model} autoGroups={props.autoGroups} />
        <p className='text-muted-foreground text-sm'>
          {t(
            'This model is not available in any group, or no group pricing information is configured.'
          )}
        </p>
      </section>
    )
  }

  const thClass = cn(
    'text-muted-foreground py-2 text-xs font-medium whitespace-normal break-words',
    !props.model.billing_usage_schema && 'tracking-wider uppercase'
  )

  if (isDynamicPricingModel(props.model)) {
    const dynamicTiers = props.model.billing_usage_schema
      ? getTaskPricingDisplayTiers(
          props.model.billing_expr,
          props.model.billing_usage_schema
        )
      : getDynamicPricingTiers(props.model)
    const hasRequestPrice = dynamicTiers.some(
      (tier) => !('unitPrices' in tier) && tier.billingUnit === 'request'
    )

    if (dynamicTiers.length === 0) {
      return (
        <section>
          {!props.hideTitle && (
            <SectionTitle>{t('Pricing by Group')}</SectionTitle>
          )}
          <AutoGroupChain model={props.model} autoGroups={props.autoGroups} />
          <div className='rounded-lg border border-amber-200/70 bg-amber-50/70 p-3 dark:border-amber-500/20 dark:bg-amber-500/10'>
            <div className='text-sm font-medium text-amber-800 dark:text-amber-200'>
              {t('Special billing expression')}
            </div>
            <p className='text-muted-foreground mt-1 text-xs'>
              {t(
                pricingDisplayFallbackKey(
                  props.model.billing_expr || '',
                  props.model.billing_usage_schema
                )
              )}
            </p>
            <div className='mt-3'>
              <div className='text-muted-foreground mb-1 text-[10px] font-medium tracking-wider uppercase'>
                {t('Raw expression')}
              </div>
              <code className='text-muted-foreground bg-background/80 block max-h-28 overflow-auto rounded-md border px-2 py-1.5 font-mono text-xs break-all'>
                {props.model.billing_expr}
              </code>
            </div>
          </div>
        </section>
      )
    }

    const usageExampleRows = evaluateTaskUsageExamples(
      props.model.billing_expr,
      props.model.billing_usage_schema,
      props.model.billing_usage_examples
    )
    const priceFields = getDynamicPriceFields(dynamicTiers, {
      modelName: props.model.model_name,
      tokenUnit: props.tokenUnit,
      showRechargePrice,
      priceRate: props.priceRate,
      usdExchangeRate: props.usdExchangeRate,
      groupRatioMultiplier: 1,
      usageSchema: props.model.billing_usage_schema,
    })
    const formattedPricesByGroup = new Map(
      availableGroups.map((group) => {
        const ratio = props.groupRatio[group] || 1
        return [
          group,
          getDynamicFormattedPricesByTier(dynamicTiers, {
            modelName: props.model.model_name,
            tokenUnit: props.tokenUnit,
            showRechargePrice,
            priceRate: props.priceRate,
            usdExchangeRate: props.usdExchangeRate,
            groupRatioMultiplier: ratio,
            usageSchema: props.model.billing_usage_schema,
          }),
        ] as const
      })
    )

    return (
      <section>
        {!props.hideTitle && (
          <SectionTitle>{t('Pricing by Group')}</SectionTitle>
        )}
        <AutoGroupChain model={props.model} autoGroups={props.autoGroups} />
        <div className='space-y-3'>
          {availableGroups.map((group) => {
            const ratio = props.groupRatio[group] || 1
            const formattedPricesByTier =
              formattedPricesByGroup.get(group) ??
              new Map<DynamicPricingTier, Map<string, string>>()
            const thresholdNotes = taskThresholdNotes(
              dynamicTiers.filter(
                (tier): tier is ParsedTaskTier => 'unitPrices' in tier
              ),
              props.model.billing_usage_schema,
              i18n.language,
              t,
              (price) =>
                formatTaskUsageUnitPrice(price, {
                  tokenUnit: props.tokenUnit,
                  showRechargePrice,
                  priceRate: props.priceRate,
                  usdExchangeRate: props.usdExchangeRate,
                  groupRatioMultiplier: ratio,
                })
            )

            return (
              <div key={group} className='overflow-hidden rounded-lg border'>
                <div className='bg-muted/20 flex items-center justify-between gap-3 border-b px-3 py-2'>
                  <GroupBadge group={group} size='sm' />
                  <span className='text-muted-foreground font-mono text-xs'>
                    {ratio}x
                  </span>
                </div>
                <StaticDataTable
                  className='rounded-none border-0'
                  tableClassName='text-sm'
                  headerRowClassName='hover:bg-transparent'
                  data={dynamicTiers}
                  getRowKey={(tier, tierIndex) =>
                    `${group}-${tier.label}-${tierIndex}`
                  }
                  columns={[
                    ...(hasSimpleTaskPricing(props.model)
                      ? []
                      : [
                          {
                            id: 'tier',
                            header: props.model.billing_usage_schema
                              ? t('Applicable conditions')
                              : t('Tier'),
                            className: thClass,
                            cellClassName:
                              'text-muted-foreground py-2.5 whitespace-normal break-words',
                            cell: (tier: DynamicPricingTier) => {
                              if ('unitPrices' in tier) {
                                return (
                                  taskTierConditions(
                                    tier as ParsedTaskTier,
                                    props.model.billing_usage_schema,
                                    i18n.language,
                                    t
                                  ) ||
                                  t(
                                    dynamicTiers.length > 1
                                      ? 'Other cases'
                                      : 'All requests'
                                  )
                                )
                              }
                              if (tier.conditionText) {
                                return `${tier.label}: ${formatBillingCondition(tier.conditionText, t, i18n.language) ?? tier.conditionText}`
                              }
                              return tier.label || t('Default')
                            },
                          },
                        ]),
                    ...priceFields.map((fieldEntry) => {
                      const unitLabelKey =
                        getDynamicPriceUnitLabelKey(fieldEntry)
                      let unitLabel = taskUsageUnitLabel(
                        fieldEntry,
                        i18n.language,
                        unitLabelKey ? t(unitLabelKey) : ''
                      )
                      if (!unitLabel && hasRequestPrice) {
                        unitLabel = t('{{unit}} tokens', {
                          unit: tokenUnitLabel,
                        })
                      }
                      const fieldLabel =
                        fieldEntry.labelKind === 'schema' ? (
                          <DynamicPriceEntryLabel entry={fieldEntry} />
                        ) : (
                          t(fieldEntry.shortLabel)
                        )
                      return {
                        id: fieldEntry.field,
                        header: unitLabel ? (
                          <>
                            {fieldLabel}
                            {` / ${unitLabel}`}
                          </>
                        ) : (
                          fieldLabel
                        ),
                        className: `${thClass} text-right`,
                        cellClassName: 'py-2.5 text-right font-mono',
                        cell: (tier: (typeof dynamicTiers)[number]) =>
                          formattedPricesByTier
                            .get(tier)
                            ?.get(fieldEntry.field) ?? '-',
                      }
                    }),
                  ]}
                />
                {thresholdNotes.length > 0 && (
                  <div className='text-muted-foreground border-t px-3 py-2 text-xs'>
                    {thresholdNotes.map((note) => (
                      <div
                        key={note.field}
                      >{`${note.label}: ${note.text}`}</div>
                    ))}
                  </div>
                )}
                {usageExampleRows.length > 0 ? (
                  <div className='border-t'>
                    <div className='text-muted-foreground px-3 pt-2 text-[10px] font-medium tracking-wider uppercase'>
                      {t('Price examples')}
                    </div>
                    <StaticDataTable
                      className='rounded-none border-0'
                      tableClassName='text-sm'
                      headerRowClassName='hover:bg-transparent'
                      data={usageExampleRows}
                      getRowKey={(row) => `${group}-${row.label}`}
                      columns={[
                        {
                          id: 'spec',
                          header: t('Spec'),
                          className: thClass,
                          cellClassName: 'text-muted-foreground py-2.5',
                          cell: (row) => row.label,
                        },
                        {
                          id: 'price',
                          header: t('Example price'),
                          className: `${thClass} text-right`,
                          cellClassName: 'py-2.5 text-right font-mono',
                          cell: (row) =>
                            `≈ ${formatTaskUsageUnitPrice(row.total, {
                              tokenUnit: props.tokenUnit,
                              showRechargePrice,
                              priceRate: props.priceRate,
                              usdExchangeRate: props.usdExchangeRate,
                              groupRatioMultiplier: ratio,
                            })}`,
                        },
                      ]}
                    />
                    <p className='text-muted-foreground/40 px-3 pb-2 text-[10px]'>
                      {t('Approximate prices for common specs.')}
                    </p>
                  </div>
                ) : null}
              </div>
            )
          })}
          <p className='text-muted-foreground/40 mt-1.5 text-[10px]'>
            {dynamicTiers.some(
              (tier) => 'unitPrices' in tier || tier.billingUnit === 'request'
            )
              ? t('Prices shown per usage unit')
              : t('Prices shown per {{unit}} tokens', { unit: tokenUnitLabel })}
          </p>
        </div>
      </section>
    )
  }

  if (isUnconfiguredTaskUsageModel(props.model)) {
    return (
      <section>
        {!props.hideTitle && (
          <SectionTitle>{t('Pricing by Group')}</SectionTitle>
        )}
        <AutoGroupChain model={props.model} autoGroups={props.autoGroups} />
        <UnconfiguredTaskPricingNotice model={props.model} />
      </section>
    )
  }

  const renderGroupPrice = (group: string, type: PriceType) =>
    formatGroupPrice(
      props.model,
      group,
      type,
      props.tokenUnit,
      showRechargePrice,
      props.priceRate,
      props.usdExchangeRate,
      props.groupRatio
    )
  const renderFixedGroupPrice = (group: string) =>
    formatFixedPrice(
      props.model,
      group,
      showRechargePrice,
      props.priceRate,
      props.usdExchangeRate,
      props.groupRatio
    )

  const sortedGroups = [...availableGroups].sort(
    (a, b) => (props.groupRatio[a] ?? 1) - (props.groupRatio[b] ?? 1)
  )
  const lowestRatio = sortedGroups.length
    ? (props.groupRatio[sortedGroups[0]] ?? 1)
    : 1

  return (
    <section className='pz-sec'>
      {!props.hideTitle && (
        <SectionTitle aside={t('Official price × Group ratio')}>
          {t('Pricing by Group')}
        </SectionTitle>
      )}
      <AutoGroupChain model={props.model} autoGroups={props.autoGroups} />
      <StaticDataTable
        className='pz-dt-tbl'
        tableClassName='text-sm'
        headerRowClassName='hover:bg-transparent'
        data={sortedGroups}
        getRowKey={(group) => group}
        getRowClassName={(group) =>
          group === props.activeGroupKey ? 'pz-row-cur' : undefined
        }
        columns={[
          {
            id: 'group',
            header: t('Group'),
            className: thClass,
            cellClassName: 'py-2.5',
            cell: (group) => {
              const ratio = props.groupRatio[group] ?? 1
              const desc = props.usableGroup[group]?.desc
              return (
                <span className='inline-flex items-center gap-1.5'>
                  <GroupBadge group={desc || group} size='sm' />
                  {sortedGroups.length > 1 && ratio === lowestRatio && (
                    <span className='pz-low-tag'>{t('Lowest')}</span>
                  )}
                </span>
              )
            },
          },
          {
            id: 'ratio',
            header: t('Ratio'),
            className: `${thClass} text-right`,
            cellClassName: 'text-muted-foreground py-2.5 text-right font-mono',
            cell: (group) => formatMultiplier(props.groupRatio[group] ?? 1),
          },
          ...(isTokenBased
            ? [
                {
                  id: 'input',
                  header: t('Input'),
                  className: `${thClass} text-right`,
                  cellClassName: 'pz-or-cell py-2.5 text-right font-mono',
                  cell: (group: string) => renderGroupPrice(group, 'input'),
                },
                {
                  id: 'output',
                  header: t('Output'),
                  className: `${thClass} text-right`,
                  cellClassName: 'py-2.5 text-right font-mono',
                  cell: (group: string) => renderGroupPrice(group, 'output'),
                },
                ...extraPriceTypes.map((ep) => ({
                  id: ep.type,
                  header: ep.label,
                  className: `${thClass} text-right`,
                  cellClassName: 'py-2.5 text-right font-mono',
                  cell: (group: string) => renderGroupPrice(group, ep.type),
                })),
              ]
            : [
                {
                  id: 'price',
                  header: t('Price'),
                  className: `${thClass} text-right`,
                  cellClassName: 'pz-or-cell py-2.5 text-right font-mono',
                  cell: renderFixedGroupPrice,
                },
              ]),
          {
            id: 'savings',
            header: t('vs Official'),
            className: `${thClass} text-right`,
            cellClassName: 'py-2.5 text-right font-mono text-xs',
            cell: (group) => {
              const ratio = props.groupRatio[group] ?? 1
              if (ratio < 1) {
                return t('Save {{pct}}%', {
                  pct: Math.round((1 - ratio) * 100),
                })
              }
              if (ratio === 1) return t('Base')
              return `+${Math.round((ratio - 1) * 100)}%`
            },
          },
        ]}
      />
      {isTokenBased && (
        <p className='text-muted-foreground mt-1.5 text-[11px]'>
          {t('Prices shown per {{unit}} tokens', { unit: tokenUnitLabel })}
        </p>
      )}
    </section>
  )
}

function ModelQuickEstimator(props: {
  model: PricingModel
  groupRatio: number
  groupLabel?: string
  priceRate: number
  usdExchangeRate: number
  showRechargePrice: boolean
}) {
  const { t } = useTranslation()
  const [inputK, setInputK] = useState(4)
  const [outputK, setOutputK] = useState(1)
  const [callsPerDay, setCallsPerDay] = useState(50)

  const effectiveTokens = resolveEffectiveOfficialTokenPrices(props.model)
  const effectiveRequest = resolveEffectiveOfficialRequestPrice(props.model)
  const isToken = effectiveTokens !== null || isTokenBasedModel(props.model)
  const ratio = props.groupRatio || 1

  let perCallUsd = 0
  if (effectiveTokens) {
    const inPer1M = effectiveTokens.input * ratio
    const outPer1M = effectiveTokens.output * ratio
    perCallUsd = (inputK / 1000) * inPer1M + (outputK / 1000) * outPer1M
  } else if (effectiveRequest !== null) {
    perCallUsd = effectiveRequest * ratio
  } else if (isToken) {
    const inPer1M = calculateTokenPrice(props.model, 'input', 1) * ratio
    const outPer1M = calculateTokenPrice(props.model, 'output', 1) * ratio
    perCallUsd = (inputK / 1000) * inPer1M + (outputK / 1000) * outPer1M
  } else {
    perCallUsd = (Number(props.model.model_price) || 0) * ratio
  }

  const adjustedPerCallUsd = props.showRechargePrice
    ? (perCallUsd * props.priceRate) / (props.usdExchangeRate || 1)
    : perCallUsd
  const perCallDisplay = formatBillingCurrencyFromUSD(adjustedPerCallUsd, {
    digitsLarge: 4,
    digitsSmall: 6,
    abbreviate: false,
  })
  const monthlyDisplay = formatBillingCurrencyFromUSD(
    adjustedPerCallUsd * callsPerDay * 30,
    {
      digitsLarge: 2,
      digitsSmall: 4,
      abbreviate: false,
    }
  )

  return (
    <section className='pz-sec'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <SectionTitle>
          <span className='inline-flex items-center gap-1.5'>
            <Calculator className='size-3.5' aria-hidden='true' />
            {t('Cost Estimator')}
            {props.groupLabel ? ` · ${props.groupLabel}` : ''}
          </span>
        </SectionTitle>
        <Link
          to='/playground'
          className='inline-flex h-7 items-center gap-1.5 rounded-lg bg-[#ff4f1f] px-3 font-mono text-[11px] font-bold text-white shadow-xs transition-colors hover:bg-[#141413]'
        >
          <Play className='size-3' aria-hidden='true' />
          {t('Try in Playground')}
        </Link>
      </div>

      <div className='mt-2.5 rounded-2xl border border-black/10 bg-[#f4f1ea]/70 p-4 dark:border-white/12 dark:bg-[#141413]'>
        {isToken ? (
          <div className='grid gap-3 sm:grid-cols-3'>
            <label className='flex flex-col gap-1 text-xs'>
              <span className='font-mono text-[10.5px] opacity-70'>
                {t('Input')} ({inputK}K tokens)
              </span>
              <input
                type='range'
                min={1}
                max={128}
                step={1}
                value={inputK}
                onChange={(e) => setInputK(Number(e.target.value))}
                className='accent-[#ff4f1f]'
              />
            </label>
            <label className='flex flex-col gap-1 text-xs'>
              <span className='font-mono text-[10.5px] opacity-70'>
                {t('Output')} ({outputK}K tokens)
              </span>
              <input
                type='range'
                min={1}
                max={32}
                step={1}
                value={outputK}
                onChange={(e) => setOutputK(Number(e.target.value))}
                className='accent-[#ff4f1f]'
              />
            </label>
            <label className='flex flex-col gap-1 text-xs'>
              <span className='font-mono text-[10.5px] opacity-70'>
                {t('Requests / day')} ({callsPerDay})
              </span>
              <input
                type='range'
                min={10}
                max={1000}
                step={10}
                value={callsPerDay}
                onChange={(e) => setCallsPerDay(Number(e.target.value))}
                className='accent-[#ff4f1f]'
              />
            </label>
          </div>
        ) : (
          <label className='flex flex-col gap-1 text-xs'>
            <span className='font-mono text-[10.5px] opacity-70'>
              {t('Requests / day')} ({callsPerDay})
            </span>
            <input
              type='range'
              min={10}
              max={1000}
              step={10}
              value={callsPerDay}
              onChange={(e) => setCallsPerDay(Number(e.target.value))}
              className='accent-[#ff4f1f]'
            />
          </label>
        )}

        <div className='mt-3.5 grid grid-cols-2 gap-3 border-t border-dashed border-black/12 pt-3 dark:border-white/12'>
          <div>
            <div className='font-mono text-[10px] uppercase opacity-60'>
              {t('Est. per request')}
            </div>
            <div className='mt-0.5 font-mono text-lg font-bold text-[#ff4f1f] tabular-nums'>
              {perCallDisplay}
            </div>
          </div>
          <div>
            <div className='font-mono text-[10px] uppercase opacity-60'>
              {t('Est. monthly (30d)')}
            </div>
            <div className='mt-0.5 font-mono text-lg font-bold tabular-nums'>
              {monthlyDisplay}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

const TAB_VALUES = ['overview', 'performance', 'api'] as const
type TabValue = (typeof TAB_VALUES)[number]

const TAB_META: Record<TabValue, { labelKey: string; badge: string }> = {
  overview: { labelKey: 'Overview', badge: 'OVERVIEW' },
  performance: { labelKey: 'Performance', badge: 'PERF' },
  api: { labelKey: 'Integration', badge: 'API' },
}

export interface ModelDetailsContentProps {
  model: PricingModel
  groupRatio: Record<string, number>
  usableGroup: Record<string, { desc: string; ratio: number }>
  endpointMap: Record<string, { path?: string; method?: string }>
  autoGroups: string[]
  priceRate: number
  usdExchangeRate: number
  tokenUnit: TokenUnit
  showRechargePrice?: boolean
  selectedGroup?: string
  pinned?: boolean
  onTogglePin?: (modelName: string) => void
  onClose?: () => void
}

export function ModelDetailsContent(props: ModelDetailsContentProps) {
  const { t } = useTranslation()
  const showRechargePrice = props.showRechargePrice ?? false
  // The group pricing tabs list a model-level base price beside the plugin
  // prices.
  const baseModel = useMemo(() => withBasePricing(props.model), [props.model])

  const isDynamic =
    baseModel.billing_mode === 'tiered_expr' && Boolean(baseModel.billing_expr)

  const simpleTaskPricing = hasSimpleTaskPricing(baseModel)
  const taskTiers = getTaskPricingDisplayTiers(
    baseModel.billing_expr,
    baseModel.billing_usage_schema
  )
  const showBasePrices =
    !baseModel.billing_usage_schema ||
    simpleTaskPricing ||
    taskTiers.length === 0

  const modelWithRatios = useMemo(
    () =>
      props.model.group_ratio
        ? props.model
        : { ...props.model, group_ratio: props.groupRatio },
    [props.model, props.groupRatio]
  )
  const activeGroup = useMemo(
    () =>
      getActiveDisplayGroup(
        modelWithRatios,
        props.selectedGroup,
        props.usableGroup
      ),
    [modelWithRatios, props.selectedGroup, props.usableGroup]
  )

  return (
    <div className='pz-details @container/details'>
      <Tabs defaultValue='overview' className='gap-0'>
        <ModelHeader
          model={props.model}
          activeGroupLabel={
            activeGroup
              ? `${activeGroup.label} ${formatMultiplier(activeGroup.ratio)}`
              : undefined
          }
          pinned={props.pinned}
          onTogglePin={props.onTogglePin}
          onClose={props.onClose}
          tabsSlot={
            <TabsList className='pz-dt-tabs'>
              {TAB_VALUES.map((value) => (
                <TabsTrigger key={value} value={value} className='pz-dt-tab'>
                  <span>{t(TAB_META[value].labelKey)}</span>
                  <b>{TAB_META[value].badge}</b>
                </TabsTrigger>
              ))}
            </TabsList>
          }
        />

        <div className='pz-db'>
          <TabsContent value='overview' className='space-y-6 outline-none'>
            {showBasePrices && (
              <PriceSection
                model={baseModel}
                priceRate={props.priceRate}
                usdExchangeRate={props.usdExchangeRate}
                tokenUnit={props.tokenUnit}
                showRechargePrice={showRechargePrice}
                activeGroup={activeGroup}
              />
            )}
            {isDynamic && !simpleTaskPricing && (
              <section className='pz-sec'>
                <SectionTitle>{t('Tiered pricing')}</SectionTitle>
                <DynamicPricingBreakdown
                  modelName={baseModel.model_name}
                  billingExpr={baseModel.billing_expr}
                  usageSchema={baseModel.billing_usage_schema}
                  taskPriceOptions={{
                    showRechargePrice,
                    priceRate: props.priceRate,
                    usdExchangeRate: props.usdExchangeRate,
                  }}
                />
              </section>
            )}
            <GroupPricingSection
              model={props.model}
              groupRatio={props.groupRatio}
              usableGroup={props.usableGroup}
              autoGroups={props.autoGroups}
              priceRate={props.priceRate}
              usdExchangeRate={props.usdExchangeRate}
              tokenUnit={props.tokenUnit}
              showRechargePrice={showRechargePrice}
              activeGroupKey={activeGroup?.key}
            />
            <ModelBackendDetailsSection model={props.model} />
          </TabsContent>

          <TabsContent value='performance' className='outline-none'>
            <ModelDetailsPerformance model={props.model} />
          </TabsContent>

          <TabsContent value='api' className='space-y-5 outline-none'>
            <ModelQuickEstimator
              model={baseModel}
              groupRatio={activeGroup?.ratio ?? 1}
              groupLabel={activeGroup?.label}
              priceRate={props.priceRate}
              usdExchangeRate={props.usdExchangeRate}
              showRechargePrice={showRechargePrice}
            />
            <ModelDetailsApi
              model={props.model}
              endpointMap={props.endpointMap}
            />
          </TabsContent>
        </div>
      </Tabs>
    </div>
  )
}

// ----------------------------------------------------------------------------
// Drawer & page wrappers
// ----------------------------------------------------------------------------

export interface ModelDetailsDrawerProps extends ModelDetailsContentProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function ModelDetailsDrawer(props: ModelDetailsDrawerProps) {
  const { t } = useTranslation()
  const { open, onOpenChange, ...contentProps } = props

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side='right'
        showCloseButton={false}
        className={sideDrawerContentClassName(
          cn(
            FRIDGE_LAYER,
            'pz-layer pz-sheet sm:max-w-[660px] lg:max-w-[700px]'
          )
        )}
      >
        <SheetHeader className='sr-only'>
          <SheetTitle>{props.model.model_name}</SheetTitle>
          <SheetDescription>{t('Model details')}</SheetDescription>
        </SheetHeader>
        <div className='pz-sheet-scroll flex-1 overflow-y-auto'>
          <ModelDetailsContent
            {...contentProps}
            onClose={() => onOpenChange(false)}
          />
        </div>
      </SheetContent>
    </Sheet>
  )
}

export function ModelDetails() {
  const { t } = useTranslation()
  const { modelId } = useParams({ from: '/pricing/$modelId/' })
  const search = useSearch({ from: '/pricing/$modelId/' })
  const navigate = useNavigate()

  const {
    models,
    groupRatio,
    usableGroup,
    endpointMap,
    autoGroups,
    isLoading,
    priceRate,
    usdExchangeRate,
  } = usePricingData()

  const tokenUnit: TokenUnit =
    search.tokenUnit === 'K' ? 'K' : DEFAULT_TOKEN_UNIT

  const model = useMemo(() => {
    if (!models || !modelId) return null
    return models.find((m) => m.model_name === modelId) || null
  }, [models, modelId])

  const handleBack = () => {
    navigate({ to: '/pricing', search })
  }

  if (isLoading) {
    return (
      <PlazaShell unit={tokenUnit}>
        <div className='pz-wrap pz-detail-page'>
          <div className='pz-detail-card p-6'>
            <Skeleton className='mb-4 h-5 w-16' />
            <div className='space-y-2'>
              <Skeleton className='h-7 w-64' />
              <Skeleton className='h-4 w-40' />
              <Skeleton className='h-4 w-full max-w-md' />
            </div>
            <div className='mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4'>
              {MODEL_DETAILS_SKELETON_KEYS.map((key) => (
                <Skeleton key={`metric-${key}`} className='h-16 w-full' />
              ))}
            </div>
            <div className='mt-6 space-y-3'>
              {MODEL_DETAILS_SKELETON_KEYS.map((key) => (
                <Skeleton key={`section-${key}`} className='h-24 w-full' />
              ))}
            </div>
          </div>
        </div>
      </PlazaShell>
    )
  }

  if (!model) {
    return (
      <PlazaShell unit={tokenUnit}>
        <div className='pz-wrap pz-detail-page'>
          <div className='pz-empty'>
            <h3>{t('Model not found')}</h3>
            <p>{t("The model you're looking for doesn't exist.")}</p>
            <button
              type='button'
              onClick={handleBack}
              className='pz-stk pz-stk-ink'
            >
              {t('Back to Models')}
            </button>
          </div>
        </div>
      </PlazaShell>
    )
  }

  return (
    <PlazaShell unit={tokenUnit}>
      <div className='pz-wrap pz-detail-page'>
        <button type='button' onClick={handleBack} className='pz-stk pz-back'>
          <ArrowLeft className='size-3.5' aria-hidden='true' />
          {t('Back')}
        </button>

        <div className='pz-detail-card'>
          <ModelDetailsContent
            model={model}
            groupRatio={groupRatio || {}}
            usableGroup={usableGroup || {}}
            autoGroups={autoGroups || []}
            priceRate={priceRate ?? 1}
            usdExchangeRate={usdExchangeRate ?? 1}
            tokenUnit={tokenUnit}
            showRechargePrice={search.rechargePrice ?? false}
            selectedGroup={search.group}
            endpointMap={
              (endpointMap as Record<
                string,
                { path?: string; method?: string }
              >) || {}
            }
          />
        </div>
      </div>
    </PlazaShell>
  )
}
