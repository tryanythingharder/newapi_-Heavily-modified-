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

import { EXCLUDED_GROUPS, FILTER_ALL } from '../constants'
import { getConfiguredGroupRatio } from '../lib/model-helpers'
import type { PricingModel, PricingVendor } from '../types'

/** Colours a vendor's ticket band and filter pill wear on the model plaza. */
export type VendorPalette = { bg: string; fg: string; acc: string }

/** Vendors without a magnet wear crisp black ink. */
export const INK_PALETTE: VendorPalette = {
  bg: '#0A0A0A',
  fg: '#F2EFE6',
  acc: '#FFD23F',
}

/**
 * Ticket-band palette overrides where the v7 plaza header uses a darker
 * contrast band than the homepage magnet (e.g. OpenAI wears ink/cream).
 */
const PLAZA_BAND_OVERRIDES: Record<string, VendorPalette> = {
  openai: { bg: '#0A0A0A', fg: '#F2EFE6', acc: '#FF4F1F' },
  moonshot: { bg: '#D9A21B', fg: '#0A0A0A', acc: '#F2EFE6' },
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

export function vendorPalette(
  vendorName?: string,
  vendorIcon?: string,
  modelName?: string
): VendorPalette {
  const magnet = findMagnet(vendorName, vendorIcon, modelName)
  if (!magnet) return INK_PALETTE
  return PLAZA_BAND_OVERRIDES[magnet.id] ?? magnet
}

export function modelPalette(model: PricingModel): VendorPalette {
  return vendorPalette(model.vendor_name, model.vendor_icon, model.model_name)
}

export function paletteStyle(palette: VendorPalette): CSSProperties {
  return {
    '--pc': palette.bg,
    '--pf': palette.fg,
    '--v-bg': palette.bg,
    '--v-fg': palette.fg,
    '--v-acc': palette.acc,
  } as CSSProperties
}

export type ActiveGroupInfo = {
  key: string
  label: string
  ratio: number
}

/**
 * Resolves the active group name and multiplier shown on a model's ticket
 * sticker (either the selected group or the cheapest available group).
 */
export function getActiveDisplayGroup(
  model: PricingModel,
  selectedGroup?: string,
  usableGroup?: Record<string, { desc: string; ratio: number }>
): ActiveGroupInfo | null {
  const groups = (model.enable_groups ?? []).filter(
    (g) => !EXCLUDED_GROUPS.includes(g)
  )
  if (groups.length === 0) return null
  const ratios = model.group_ratio ?? {}

  if (
    selectedGroup &&
    selectedGroup !== FILTER_ALL &&
    groups.includes(selectedGroup)
  ) {
    const ratio = getConfiguredGroupRatio(ratios, selectedGroup)
    return {
      key: selectedGroup,
      label: usableGroup?.[selectedGroup]?.desc || selectedGroup,
      ratio,
    }
  }

  let bestKey = groups[0]
  let bestRatio = getConfiguredGroupRatio(ratios, bestKey)
  for (const group of groups.slice(1)) {
    const r = getConfiguredGroupRatio(ratios, group)
    if (r < bestRatio) {
      bestKey = group
      bestRatio = r
    }
  }
  return {
    key: bestKey,
    label: usableGroup?.[bestKey]?.desc || bestKey,
    ratio: bestRatio,
  }
}

export function formatMultiplier(ratio: number): string {
  const rounded = Number(ratio.toFixed(3))
  return `×${Number.isInteger(rounded) ? rounded : rounded}`
}

export type VendorMagnet = {
  vendor: PricingVendor
  magnet?: MagnetProvider
  count: number
}
