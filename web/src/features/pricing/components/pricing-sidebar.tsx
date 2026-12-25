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
import {
  AlignLeft,
  Code2,
  Eye,
  Image,
  Mic,
  Video,
  Wrench,
  Zap,
} from 'lucide-react'
import {
  memo,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

import {
  ENDPOINT_TYPES,
  FILTER_ALL,
  QUOTA_TYPES,
  getEndpointTypeLabels,
  getQuotaTypeLabels,
} from '../constants'
import { getModelQuotaType, parseTags } from '../lib/filters'
import { vendorPalette } from '../plaza/vendor-palette'
import type { PricingModel, PricingVendor } from '../types'

type FilterOption = {
  value: string
  label: string
  count?: number
  suffix?: string
  icon?: ReactNode
  swatch?: string
  activeStyle?: CSSProperties
}

type FilterFacetProps = {
  title: string
  kicker: string
  value: string
  options: FilterOption[]
  onChange: (value: string) => void
  isProvider?: boolean
  maxVisible?: number
}

export interface PricingSidebarProps {
  quotaTypeFilter: string
  endpointTypeFilter: string
  vendorFilter: string
  groupFilter: string
  tagFilter: string
  onQuotaTypeChange: (value: string) => void
  onEndpointTypeChange: (value: string) => void
  onVendorChange: (value: string) => void
  onGroupChange: (value: string) => void
  onTagChange: (value: string) => void
  vendors: PricingVendor[]
  groups: string[]
  groupRatios?: Record<string, number>
  tags: string[]
  models: PricingModel[]
  hasActiveFilters: boolean
  onClearFilters: () => void
  className?: string
  /** Sections to show, in order. */
  sections?: FilterSectionKey[]
}

export type FilterSectionKey = 'group' | 'vendor' | 'tag' | 'quota' | 'endpoint'

const ALL_SECTIONS: FilterSectionKey[] = [
  'quota',
  'vendor',
  'tag',
  'endpoint',
  'group',
]

function formatGroupRatio(ratio: number | undefined): string | undefined {
  if (ratio == null) return undefined
  const formatted = Number.isInteger(ratio)
    ? ratio.toString()
    : ratio.toFixed(3).replace(/0+$/, '').replace(/\.$/, '')
  return `x${formatted}`
}

function getTagIcon(tag: string): ReactNode {
  const low = tag.toLowerCase()
  if (
    low.includes('vision') ||
    low.includes('视觉') ||
    low.includes('multimodal')
  ) {
    return <Eye className='size-3 shrink-0' aria-hidden='true' />
  }
  if (
    low.includes('tool') ||
    low.includes('function') ||
    low.includes('agent') ||
    low.includes('工具')
  ) {
    return <Wrench className='size-3 shrink-0' aria-hidden='true' />
  }
  if (
    low.includes('reason') ||
    low.includes('think') ||
    low.includes('推理') ||
    low.includes('r1')
  ) {
    return <Zap className='size-3 shrink-0' aria-hidden='true' />
  }
  if (
    low.includes('long') ||
    low.includes('context') ||
    low.includes('长上下文')
  ) {
    return <AlignLeft className='size-3 shrink-0' aria-hidden='true' />
  }
  if (low.includes('code') || low.includes('codex') || low.includes('编程')) {
    return <Code2 className='size-3 shrink-0' aria-hidden='true' />
  }
  if (low.includes('image') || low.includes('图片')) {
    return <Image className='size-3 shrink-0' aria-hidden='true' />
  }
  if (low.includes('video') || low.includes('视频')) {
    return <Video className='size-3 shrink-0' aria-hidden='true' />
  }
  if (low.includes('audio') || low.includes('speech') || low.includes('语音')) {
    return <Mic className='size-3 shrink-0' aria-hidden='true' />
  }
  return null
}

function FacetSection(props: FilterFacetProps) {
  const { t } = useTranslation()
  const [expanded, setExpanded] = useState(false)
  const limit = props.maxVisible
  const canCollapse = limit != null && props.options.length > limit
  const visibleOptions = useMemo(() => {
    if (!canCollapse || expanded) return props.options
    const head = props.options.slice(0, limit)
    if (
      props.value !== FILTER_ALL &&
      !head.some((opt) => opt.value === props.value)
    ) {
      const selected = props.options.find((opt) => opt.value === props.value)
      if (selected) return [...head.slice(0, limit - 1), selected]
    }
    return head
  }, [canCollapse, expanded, limit, props.options, props.value])

  return (
    <div className='pz-fac'>
      <h4>
        {props.title}
        <span>{props.kicker}</span>
      </h4>
      <div className='pz-fg'>
        {visibleOptions.map((option) => {
          const active = props.value === option.value
          const isZero =
            option.count === 0 && !active && option.value !== FILTER_ALL
          return (
            <button
              key={option.value}
              type='button'
              onClick={() => props.onChange(option.value)}
              aria-pressed={active}
              title={option.label}
              style={option.activeStyle}
              className={cn(
                'pz-fo',
                props.isProvider && option.swatch && 'is-pv',
                active && 'is-on',
                isZero && 'is-dis',
                option.value === FILTER_ALL && 'is-all'
              )}
            >
              {option.swatch && (
                <span
                  className='pz-pd'
                  style={{ background: option.swatch }}
                  aria-hidden='true'
                />
              )}
              {option.icon}
              <span className='pz-fo-nm'>{option.label}</span>
              {(option.suffix || option.count != null) && (
                <span className='pz-fo-c'>{option.suffix ?? option.count}</span>
              )}
            </button>
          )
        })}
      </div>
      {canCollapse && (
        <button
          type='button'
          className='pz-fac-more'
          onClick={() => setExpanded((prev) => !prev)}
        >
          {expanded
            ? t('Show fewer')
            : t('Show all ({{count}})', { count: props.options.length })}
        </button>
      )}
    </div>
  )
}

export const PricingSidebar = memo(function PricingSidebar(
  props: PricingSidebarProps
) {
  const { t } = useTranslation()
  const counts = useMemo(() => {
    const vendors = new Map<string, number>()
    const tags = new Map<string, number>()
    const endpoints = new Map<string, number>()
    const quotas = { token: 0, request: 0, task: 0 }
    for (const model of props.models) {
      if (model.vendor_name) {
        vendors.set(
          model.vendor_name,
          (vendors.get(model.vendor_name) ?? 0) + 1
        )
      }
      for (const tag of new Set(
        parseTags(model.tags).map((tag) => tag.toLowerCase())
      )) {
        tags.set(tag, (tags.get(tag) ?? 0) + 1)
      }
      for (const endpoint of new Set(model.supported_endpoint_types ?? [])) {
        endpoints.set(endpoint, (endpoints.get(endpoint) ?? 0) + 1)
      }
      const quotaType = getModelQuotaType(model)
      if (quotaType) quotas[quotaType]++
    }
    return { vendors, tags, endpoints, quotas }
  }, [props.models])

  const quotaTypeLabels = getQuotaTypeLabels(t)
  const endpointTypeLabels = getEndpointTypeLabels(t)

  const vendorOptions: FilterOption[] = [
    {
      value: FILTER_ALL,
      label: t('All Vendors'),
      count: props.models.length,
    },
    ...props.vendors
      .map((vendor) => {
        const pal = vendorPalette(vendor.name, vendor.icon)
        return {
          value: vendor.name,
          label: vendor.name,
          count: counts.vendors.get(vendor.name) ?? 0,
          swatch: pal.bg,
          activeStyle: {
            '--pc': pal.bg,
            '--pf': pal.fg,
          } as CSSProperties,
        }
      })
      .filter((vendor) => vendor.count > 0),
  ]

  const groupOptions: FilterOption[] = [
    {
      value: FILTER_ALL,
      label: t('All Groups'),
    },
    ...props.groups.map((group) => ({
      value: group,
      label: group,
      suffix: formatGroupRatio(props.groupRatios?.[group]),
    })),
  ]

  const quotaOptions: FilterOption[] = [
    {
      value: QUOTA_TYPES.ALL,
      label: quotaTypeLabels[QUOTA_TYPES.ALL],
      count: props.models.length,
    },
    {
      value: QUOTA_TYPES.TOKEN,
      label: quotaTypeLabels[QUOTA_TYPES.TOKEN],
      count: counts.quotas.token,
    },
    {
      value: QUOTA_TYPES.REQUEST,
      label: quotaTypeLabels[QUOTA_TYPES.REQUEST],
      count: counts.quotas.request,
    },
    {
      value: QUOTA_TYPES.TASK,
      label: quotaTypeLabels[QUOTA_TYPES.TASK],
      count: counts.quotas.task,
    },
  ]

  const tagOptions: FilterOption[] = [
    {
      value: FILTER_ALL,
      label: t('All Tags'),
      count: props.models.length,
    },
    ...props.tags.map((tag) => ({
      value: tag,
      label: tag,
      icon: getTagIcon(tag),
      count: counts.tags.get(tag.toLowerCase()) ?? 0,
    })),
  ]

  const endpointOptions: FilterOption[] = [
    {
      value: ENDPOINT_TYPES.ALL,
      label: endpointTypeLabels[ENDPOINT_TYPES.ALL],
      count: props.models.length,
    },
    ...Object.entries(endpointTypeLabels)
      .filter(([value]) => value !== ENDPOINT_TYPES.ALL)
      .map(([value, label]) => ({
        value,
        label,
        count: counts.endpoints.get(value) ?? 0,
      })),
  ]

  const sections: Record<FilterSectionKey, FilterFacetProps> = {
    quota: {
      title: t('Type'),
      kicker: 'TYPE',
      value: props.quotaTypeFilter,
      options: quotaOptions,
      onChange: props.onQuotaTypeChange,
    },
    vendor: {
      title: t('Provider'),
      kicker: 'PROVIDER',
      value: props.vendorFilter,
      options: vendorOptions,
      onChange: props.onVendorChange,
      isProvider: true,
      maxVisible: 11,
    },
    tag: {
      title: t('Model Tags'),
      kicker: 'CAPS',
      value: props.tagFilter,
      options: tagOptions,
      onChange: props.onTagChange,
      maxVisible: 11,
    },
    endpoint: {
      title: t('Endpoint'),
      kicker: 'ENDPOINT',
      value: props.endpointTypeFilter,
      options: endpointOptions,
      onChange: props.onEndpointTypeChange,
    },
    group: {
      title: t('Groups'),
      kicker: 'GROUPS',
      value: props.groupFilter,
      options: groupOptions,
      onChange: props.onGroupChange,
      maxVisible: 11,
    },
  }

  return (
    <aside className={cn('pz-side', props.className)}>
      <div className='pz-side-hd'>
        <span className='pz-side-title'>FILTERS</span>
        <button
          type='button'
          className='pz-reset'
          onClick={props.onClearFilters}
          disabled={!props.hasActiveFilters}
        >
          {t('Reset')}
        </button>
      </div>

      <div className='pz-fsecs'>
        {(props.sections ?? ALL_SECTIONS).map((key) => {
          if (key === 'tag' && props.tags.length === 0) return null
          return <FacetSection key={key} {...sections[key]} />
        })}
      </div>

      <p className='pz-sidenote'>
        {t(
          'Actual pay = Official price × Group ratio. Cache reads and tiered rates follow the same multiplier.'
        )}
      </p>
    </aside>
  )
})
