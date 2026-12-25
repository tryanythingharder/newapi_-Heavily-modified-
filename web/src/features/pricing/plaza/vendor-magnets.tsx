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

import { tilt } from '@/features/home/fridge/chrome'
import { getLobeIcon } from '@/lib/lobe-icon'

import { FILTER_ALL } from '../constants'
import type { PricingModel, PricingVendor } from '../types'
import { pairVendorMagnets, paletteStyle, INK_PALETTE } from './vendor-palette'

export interface VendorMagnetsProps {
  vendors: PricingVendor[]
  models: PricingModel[]
  value: string
  onChange: (vendorName: string) => void
}

/**
 * The vendor filter drawn as the homepage's magnets: one die-cut sticker per
 * vendor with its model count; pressing one sticks it (filters), pressing it
 * again (or "All") takes it off.
 */
export function VendorMagnets(props: VendorMagnetsProps) {
  const { t } = useTranslation()
  const rows = pairVendorMagnets(props.vendors, props.models)
  const allActive = props.value === FILTER_ALL

  return (
    <div
      className='pz-magnets'
      role='group'
      aria-label={t('Filter by vendor')}
      data-plaza-magnets
    >
      <button
        type='button'
        className='pz-magnet is-all'
        aria-pressed={allActive}
        onClick={() => props.onChange(FILTER_ALL)}
        style={tilt(-1)}
      >
        <span className='pz-magnet-disc' aria-hidden>
          <b>ALL</b>
        </span>
        <span className='pz-magnet-name'>{t('All Vendors')}</span>
        <span className='pz-magnet-count'>{props.models.length}</span>
      </button>
      {rows.map((row, index) => {
        const active = props.value === row.vendor.name
        const palette = row.magnet ?? INK_PALETTE
        const icon = row.magnet?.icon ?? row.vendor.icon
        return (
          <button
            key={row.vendor.id}
            type='button'
            className='pz-magnet'
            aria-pressed={active}
            data-magnet={row.magnet?.id ?? 'other'}
            onClick={() =>
              props.onChange(active ? FILTER_ALL : row.vendor.name)
            }
            style={{ ...tilt(index), ...paletteStyle(palette) }}
            title={row.vendor.description || row.vendor.name}
          >
            <span className='pz-magnet-disc' aria-hidden>
              {icon ? (
                getLobeIcon(icon, 32)
              ) : (
                <b>{row.vendor.name.charAt(0).toUpperCase()}</b>
              )}
            </span>
            <span className='pz-magnet-name'>{row.vendor.name}</span>
            <span className='pz-magnet-count'>{row.count}</span>
          </button>
        )
      })}
    </div>
  )
}
