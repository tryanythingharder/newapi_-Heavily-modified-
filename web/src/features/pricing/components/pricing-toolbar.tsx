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
import { ArrowUpDown, Check, Filter, LayoutGrid, Rows3 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import {
  sideDrawerContentClassName,
  sideDrawerFormClassName,
  sideDrawerHeaderClassName,
} from '@/components/drawer-layout'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { cn } from '@/lib/utils'

import {
  getSortLabels,
  VIEW_MODES,
  type SortOption,
  type ViewMode,
} from '../constants'
import type { PricingModel, PricingVendor, TokenUnit } from '../types'
import { PricingSidebar } from './pricing-sidebar'

export interface PricingToolbarProps {
  filteredCount: number
  totalCount?: number
  sortBy: string
  onSortChange: (value: string) => void
  tokenUnit: TokenUnit
  onTokenUnitChange: (value: TokenUnit) => void
  showRechargePrice: boolean
  onRechargePriceChange: (value: boolean) => void
  viewMode: ViewMode
  onViewModeChange: (value: ViewMode) => void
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
  activeFilterCount: number
  onClearFilters: () => void
  /** Rendered first in the bar, e.g. the search field. */
  leading?: ReactNode
}

type Segment<T extends string> = { value: T; label: ReactNode; aria?: string }

function SegmentedSticker<T extends string>(props: {
  label: string
  value: T
  segments: Segment<T>[]
  onChange: (value: T) => void
}) {
  return (
    <div role='group' aria-label={props.label} className='pz-seg'>
      {props.segments.map((segment) => (
        <button
          key={segment.value}
          type='button'
          aria-pressed={segment.value === props.value}
          aria-label={segment.aria}
          onClick={() => {
            if (segment.value !== props.value) props.onChange(segment.value)
          }}
        >
          {segment.label}
        </button>
      ))}
    </div>
  )
}

export function PricingToolbar(props: PricingToolbarProps) {
  const { t } = useTranslation()
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false)
  const sortLabels = getSortLabels(t)

  return (
    <div className='pz-toolbar'>
      <div className='pz-toolbar-row'>
        <button
          type='button'
          onClick={() => setMobileFiltersOpen(true)}
          className='pz-stk pz-filter-btn'
        >
          <Filter className='size-4' aria-hidden />
          {t('Filter')}
          {props.activeFilterCount > 0 && (
            <span className='pz-badge'>{props.activeFilterCount}</span>
          )}
        </button>
        {props.leading}

        <div className='pz-count'>
          <b>{props.filteredCount.toLocaleString()}</b>
          <span>{props.filteredCount === 1 ? t('model') : t('models')}</span>
          {props.totalCount != null &&
            props.filteredCount !== props.totalCount && (
              <span className='pz-count-total'>
                / {props.totalCount.toLocaleString()}
              </span>
            )}
        </div>

        <div className='pz-controls'>
          <SegmentedSticker
            label={t('Price display mode')}
            value={props.showRechargePrice ? 'recharge' : 'standard'}
            onChange={(value) =>
              props.onRechargePriceChange(value === 'recharge')
            }
            segments={[
              { value: 'standard', label: t('Standard') },
              { value: 'recharge', label: t('Recharge') },
            ]}
          />
          <SegmentedSticker
            label={t('Token unit')}
            value={props.tokenUnit}
            onChange={props.onTokenUnitChange}
            segments={[
              { value: 'M', label: '/1M' },
              { value: 'K', label: '/1K' },
            ]}
          />

          <DropdownMenu modal={false}>
            <DropdownMenuTrigger
              render={<button type='button' className='pz-stk pz-sort' />}
            >
              <ArrowUpDown className='size-3.5' aria-hidden />
              <span>{sortLabels[props.sortBy as SortOption] || t('Sort')}</span>
            </DropdownMenuTrigger>
            <DropdownMenuContent align='end' className='w-52'>
              <DropdownMenuGroup>
                {Object.entries(sortLabels).map(([value, label]) => (
                  <DropdownMenuItem
                    key={value}
                    onClick={() => props.onSortChange(value)}
                    className='gap-2'
                  >
                    <Check
                      className={cn(
                        'size-4 shrink-0',
                        props.sortBy === value ? 'opacity-100' : 'opacity-0'
                      )}
                    />
                    {label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>

          <SegmentedSticker
            label={t('View mode')}
            value={props.viewMode}
            onChange={props.onViewModeChange}
            segments={[
              {
                value: VIEW_MODES.CARD,
                aria: t('Card view'),
                label: (
                  <>
                    <LayoutGrid className='size-3.5' aria-hidden />
                    {t('Price tags')}
                  </>
                ),
              },
              {
                value: VIEW_MODES.TABLE,
                aria: t('Table view'),
                label: (
                  <>
                    <Rows3 className='size-3.5' aria-hidden />
                    {t('Ledger')}
                  </>
                ),
              },
            ]}
          />
        </div>
      </div>

      <Sheet open={mobileFiltersOpen} onOpenChange={setMobileFiltersOpen}>
        <SheetContent
          side='left'
          className={sideDrawerContentClassName('pz-layer sm:max-w-md')}
        >
          <SheetHeader className={sideDrawerHeaderClassName()}>
            <SheetTitle>{t('Filter')}</SheetTitle>
            <SheetDescription>
              {t('Filter models by provider, group, type, endpoint, and tags.')}
            </SheetDescription>
          </SheetHeader>
          <div className={sideDrawerFormClassName('gap-0')}>
            <PricingSidebar
              quotaTypeFilter={props.quotaTypeFilter}
              endpointTypeFilter={props.endpointTypeFilter}
              vendorFilter={props.vendorFilter}
              groupFilter={props.groupFilter}
              tagFilter={props.tagFilter}
              onQuotaTypeChange={props.onQuotaTypeChange}
              onEndpointTypeChange={props.onEndpointTypeChange}
              onVendorChange={props.onVendorChange}
              onGroupChange={props.onGroupChange}
              onTagChange={props.onTagChange}
              vendors={props.vendors}
              groups={props.groups}
              groupRatios={props.groupRatios}
              tags={props.tags}
              models={props.models}
              hasActiveFilters={props.hasActiveFilters}
              onClearFilters={props.onClearFilters}
              className='pz-filters-sheet'
            />
          </div>
        </SheetContent>
      </Sheet>
    </div>
  )
}
