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
import type { CSSProperties } from 'react'

import {
  MAGNET_PROVIDERS,
  type MagnetProvider,
} from '@/features/home/fridge/providers'

import type { PricingModel, PricingVendor } from '../types'

/** Colours a vendor's tags and magnets wear on the model square. */
export type VendorPalette = { bg: string; fg: string; acc: string }

/** Vendors without a magnet wear plain ink. */
export const INK_PALETTE: VendorPalette = {
  bg: '#1d1c1a',
  fg: '#f2efe6',
  acc: '#ffd23f',
}

/**
 * Finds the homepage magnet a pricing vendor belongs to, by the same vendor
 * name / icon aliases the homepage uses, falling back to the model name.
 */
export function findMagnet(
  vendorName?: string,
  vendorIcon?: string,
  modelName?: string
): MagnetProvider | undefined {
  const text = `${vendorName ?? ''} ${vendorIcon ?? ''}`.toLowerCase().trim()
  if (text) {
    const byVendor = MAGNET_PROVIDERS.find((p) =>
      p.vendorAliases.some((alias) => text.includes(alias))
    )
    if (byVendor || vendorName) return byVendor
  }
  if (!modelName) return undefined
  return MAGNET_PROVIDERS.find((p) => p.modelPattern.test(modelName))
}

export function modelPalette(model: PricingModel): VendorPalette {
  return (
    findMagnet(model.vendor_name, model.vendor_icon, model.model_name) ??
    INK_PALETTE
  )
}

export function paletteStyle(palette: VendorPalette): CSSProperties {
  return {
    '--v-bg': palette.bg,
    '--v-fg': palette.fg,
    '--v-acc': palette.acc,
  } as CSSProperties
}

export type VendorMagnet = {
  vendor: PricingVendor
  magnet?: MagnetProvider
  count: number
}

/**
 * Pairs every vendor the site lists with its magnet (if any) and model count.
 * Magnet vendors come first in the homepage order, the rest by model count.
 */
export function pairVendorMagnets(
  vendors: PricingVendor[],
  models: PricingModel[]
): VendorMagnet[] {
  const counts = new Map<string, number>()
  for (const model of models) {
    if (!model.vendor_name) continue
    counts.set(model.vendor_name, (counts.get(model.vendor_name) ?? 0) + 1)
  }
  const taken = new Set<string>()
  const rows: VendorMagnet[] = []
  for (const vendor of vendors) {
    const count = counts.get(vendor.name) ?? 0
    if (count === 0) continue
    let magnet = findMagnet(vendor.name, vendor.icon)
    if (magnet && taken.has(magnet.id)) magnet = undefined
    if (magnet) taken.add(magnet.id)
    rows.push({ vendor, magnet, count })
  }
  const order = (row: VendorMagnet) =>
    row.magnet ? MAGNET_PROVIDERS.indexOf(row.magnet) : MAGNET_PROVIDERS.length
  return rows.sort((a, b) => order(a) - order(b) || b.count - a.count)
}
