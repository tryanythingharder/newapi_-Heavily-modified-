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
import type { ColumnDef } from '@tanstack/react-table'
import { Pin } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { DataTableColumnHeader } from '@/components/data-table'
import { getLobeIcon } from '@/lib/lobe-icon'
import { cn } from '@/lib/utils'

import { isDynamicPricingModel } from '../lib/dynamic-price'
import { parseTags } from '../lib/filters'
import { isTokenBasedModel } from '../lib/model-helpers'
import { formatOfficialPrice } from '../lib/price'
import { LedgerList, LedgerPerfCell } from '../plaza/ledger-list'
import { modelPalette, paletteStyle } from '../plaza/vendor-palette'
import type { PricingModel } from '../types'
import { CachedPriceCell } from './cached-price-cell'
import { ModelBillingModeBadge } from './model-billing-mode-badge'
import { ModelPriceCell, type ModelPriceCellOptions } from './model-price-cell'

export type PricingColumnsOptions = ModelPriceCellOptions & {
  /** Ratio of each group, shown beside the group names. */
  groupRatio?: Record<string, number>
  pinnedModelNames?: string[]
  onTogglePin?: (modelName: string) => void
}

function formatContextShort(tokens?: number): string {
  if (!tokens || tokens <= 0) return '—'
  if (tokens >= 1_000_000) {
    const val = tokens / 1_000_000
    return `${Number.isInteger(val) ? val : val.toFixed(1)}M`
  }
  return `${Math.round(tokens / 1_000)}K`
}

export function usePricingColumns(
  options: PricingColumnsOptions = {}
): ColumnDef<PricingModel>[] {
  const { t } = useTranslation()
  const tokenUnit = options.tokenUnit ?? 'M'
  const pinnedSet = new Set(options.pinnedModelNames ?? [])

  const columns: ColumnDef<PricingModel>[] = [
    {
      id: 'index',
      header: '#',
      cell: ({ row }) => (
        <span className='pz-ledger-idx'>
          {String(row.index + 1).padStart(2, '0')}
        </span>
      ),
      size: 40,
      enableSorting: false,
    },
    {
      accessorKey: 'model_name',
      meta: { label: t('Model') },
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('Model')} />
      ),
      cell: ({ row }) => {
        const model = row.original
        const iconKey = model.icon || model.vendor_icon
        const tags = parseTags(model.tags)
        return (
          <div
            className='pz-ledger-model'
            style={paletteStyle(modelPalette(model))}
          >
            <span className='pz-ledger-chip' aria-hidden='true'>
              {iconKey
                ? getLobeIcon(iconKey, 13)
                : (model.vendor_name || model.model_name)
                    .charAt(0)
                    .toUpperCase()}
            </span>
            <span className='pz-ledger-name'>
              <span className='pz-ledger-row1'>
                <b title={model.model_name}>{model.model_name}</b>
                <span
                  className='pz-ledger-copy'
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => e.stopPropagation()}
                  role='presentation'
                >
                  <CopyButton
                    value={model.model_name}
                    tooltip={t('Copy model name')}
                    aria-label={t('Copy model name')}
                    className='size-6'
                    iconClassName='size-3'
                  />
                </span>
              </span>
              <small>
                {model.vendor_name || t('Other')}
                {tags.length > 0 && <> · {tags.slice(0, 3).join(' · ')}</>}
              </small>
            </span>
          </div>
        )
      },
      size: 206,
      minSize: 180,
    },
    {
      accessorKey: 'quota_type',
      header: t('Type'),
      cell: ({ row }) => <ModelBillingModeBadge model={row.original} />,
      size: 76,
      enableSorting: false,
    },
    {
      id: 'context_length',
      header: t('Context'),
      cell: ({ row }) => (
        <span className='pz-mono pz-ledger-ctx'>
          {formatContextShort(row.original.context_length)}
        </span>
      ),
      size: 56,
      enableSorting: false,
    },
    {
      id: 'official_price',
      header: t('Official price'),
      cell: ({ row }) => {
        const model = row.original
        if (isDynamicPricingModel(model)) {
          return <span className='pz-dim'>—</span>
        }
        if (!isTokenBasedModel(model)) {
          return (
            <span className='pz-ledger-official'>
              {formatOfficialPrice(
                model,
                'request',
                tokenUnit,
                options.showRechargePrice
              )}
            </span>
          )
        }
        return (
          <span className='pz-ledger-official'>
            {formatOfficialPrice(
              model,
              'input',
              tokenUnit,
              options.showRechargePrice
            )}
            <i> / </i>
            {formatOfficialPrice(
              model,
              'output',
              tokenUnit,
              options.showRechargePrice
            )}
          </span>
        )
      },
      size: 102,
      enableSorting: false,
    },
    {
      accessorKey: 'price',
      meta: { label: t('You pay') },
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('You pay')} />
      ),
      cell: ({ row }) => (
        <div className='pz-ledger-pay'>
          <ModelPriceCell model={row.original} options={options} />
        </div>
      ),
      size: 150,
      enableSorting: false,
    },
    {
      id: 'cached_price',
      header: t('Cached'),
      cell: ({ row }) => (
        <CachedPriceCell model={row.original} options={options} />
      ),
      size: 76,
      enableSorting: false,
    },
    {
      accessorKey: 'enable_groups',
      header: t('Groups'),
      cell: ({ row }) => (
        <LedgerList
          items={row.original.enable_groups || []}
          ratios={options.groupRatio}
        />
      ),
      size: 120,
      enableSorting: false,
    },
    {
      accessorKey: 'supported_endpoint_types',
      header: t('Endpoints'),
      cell: ({ row }) => (
        <LedgerList items={row.original.supported_endpoint_types || []} />
      ),
      size: 92,
      enableSorting: false,
    },
    {
      id: 'perf',
      header: t('Last 24h'),
      cell: ({ row }) => <LedgerPerfCell modelName={row.original.model_name} />,
      size: 112,
      enableSorting: false,
    },
  ]

  if (options.onTogglePin) {
    columns.push({
      id: 'compare',
      header: '',
      cell: ({ row }) => {
        const name = row.original.model_name
        const pinned = pinnedSet.has(name)
        return (
          <button
            type='button'
            className={cn('pz-pin pz-row-pin', pinned && 'is-on')}
            aria-pressed={pinned}
            aria-label={pinned ? t('Remove from compare') : t('Pin to compare')}
            title={pinned ? t('Remove from compare') : t('Pin to compare')}
            onClick={(e) => {
              e.stopPropagation()
              options.onTogglePin?.(name)
            }}
          >
            <Pin className='size-3.5' aria-hidden='true' />
          </button>
        )
      },
      size: 40,
      enableSorting: false,
    })
  }

  return columns
}
