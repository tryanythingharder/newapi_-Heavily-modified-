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
import { QUOTA_TYPE_VALUES } from '@/features/pricing/constants'
import {
  formatRechargeEquivalenceRate,
  resolveEffectiveOfficialRequestPrice,
  resolveEffectiveOfficialTokenPrices,
  stripTrailingZeros,
} from '@/features/pricing/lib/price'
import type { PricingModel, PricingVendor } from '@/features/pricing/types'
import { formatBillingCurrencyFromUSD } from '@/lib/currency'

import type { MagnetProvider } from './providers'

export type ProviderGroup = {
  name: string
  label: string
  desc?: string
  ratio: number
}

/**
 * Use the admin group description only when it is a concise label (e.g. "VIP")
 * rather than a long prose note or a generic prefix of the group name.
 */
export function formatGroupDisplayLabel(name: string, desc?: string): string {
  const trimmed = desc?.trim()
  if (
    trimmed &&
    trimmed.length <= 14 &&
    !/[，。,.!！?？]/.test(trimmed) &&
    !name.includes(trimmed)
  ) {
    return trimmed
  }
  return name
}

export type ProviderSummary = {
  /** vendor name as the pricing page filters it, when the site has one */
  vendorName?: string
  modelCount: number
  /** models with a usable price, preferred ones first */
  priced: PricingModel[]
  groups: ProviderGroup[]
  maxContext?: number
}

type PricingInput = {
  models: PricingModel[]
  vendors: PricingVendor[]
  groupRatio: Record<string, number>
  usableGroup: Record<string, { desc: string; ratio: number }>
}

export function hasUsablePrice(model: PricingModel): boolean {
  if (resolveEffectiveOfficialTokenPrices(model) !== null) return true
  if (resolveEffectiveOfficialRequestPrice(model) !== null) return true
  if (model.quota_type === QUOTA_TYPE_VALUES.REQUEST) {
    return (model.model_price ?? 0) > 0
  }
  return false
}

/** Official USD price per 1M tokens (honors `tiered_expr` before falling back to `model_ratio * 2`). */
export function officialPerMillion(model: PricingModel) {
  const resolved = resolveEffectiveOfficialTokenPrices(model)
  if (resolved) {
    return { input: resolved.input, output: resolved.output }
  }
  const input = model.model_ratio * 2
  return { input, output: input * model.completion_ratio }
}

/** Official USD price for per-request models (honors fixed-request tiered expressions). */
export function officialPerCall(model: PricingModel): number | null {
  return resolveEffectiveOfficialRequestPrice(model)
}

/** Group the /api/pricing payload by the twelve fridge vendors. */
export function summarizeProviders(
  providers: MagnetProvider[],
  data: PricingInput
): Record<string, ProviderSummary> {
  const vendorOf = new Map<number, MagnetProvider>()
  const vendorName = new Map<string, string>()
  for (const vendor of data.vendors) {
    const text = `${vendor.name} ${vendor.icon ?? ''}`.toLowerCase()
    const provider = providers.find((p) =>
      p.vendorAliases.some((alias) => text.includes(alias))
    )
    if (!provider || vendorOf.has(vendor.id)) continue
    vendorOf.set(vendor.id, provider)
    if (!vendorName.has(provider.id)) vendorName.set(provider.id, vendor.name)
  }

  const usable = Object.keys(data.usableGroup)
  const out: Record<string, ProviderSummary> = {}
  for (const provider of providers) {
    const models = data.models.filter((m) => {
      const byVendor = m.vendor_id ? vendorOf.get(m.vendor_id) : undefined
      if (byVendor) return byVendor.id === provider.id
      if (m.vendor?.name || m.vendor?.icon) {
        const inferredText =
          `${m.vendor.name ?? ''} ${m.vendor.icon ?? ''}`.toLowerCase()
        if (provider.vendorAliases.some((a) => inferredText.includes(a))) {
          return true
        }
      }
      return provider.modelPattern.test(m.model_name)
    })
    const rank = (m: PricingModel) => {
      const i = provider.preferred.indexOf(m.model_name)
      return i < 0 ? provider.preferred.length : i
    }
    const priced = models
      .filter(hasUsablePrice)
      .sort(
        (a, b) => rank(a) - rank(b) || a.model_name.localeCompare(b.model_name)
      )

    const groupNames = new Set<string>()
    for (const m of models) {
      for (const g of m.enable_groups ?? []) {
        if (usable.length === 0 || usable.includes(g)) groupNames.add(g)
      }
    }
    const groups = [...groupNames]
      .map((name) => {
        const desc = data.usableGroup[name]?.desc?.trim() || undefined
        return {
          name,
          label: formatGroupDisplayLabel(name, desc),
          ...(desc ? { desc } : {}),
          ratio: data.groupRatio[name] ?? 1,
        }
      })
      .sort((a, b) => a.ratio - b.ratio || a.name.localeCompare(b.name))

    const contexts = models
      .map((m) => m.context_length ?? 0)
      .filter((v) => v > 0)

    out[provider.id] = {
      vendorName: vendorName.get(provider.id),
      modelCount: models.length,
      priced,
      groups,
      maxContext: contexts.length ? Math.max(...contexts) : undefined,
    }
  }
  return out
}

export function formatContext(tokens: number): string {
  if (tokens >= 1_000_000) return `${+(tokens / 1_000_000).toFixed(1)}M`
  return `${Math.round(tokens / 1000)}K`
}

/** Group ratio as the prototype prints it: ×1.0, ×0.55 */
export function formatRatio(ratio: number): string {
  return `×${Number.isInteger(ratio * 10) ? ratio.toFixed(1) : String(+ratio.toFixed(3))}`
}

export function formatUsd(value: number): string {
  return `$${+value.toFixed(value < 0.1 ? 4 : 3)}`
}

export type PriceRates = { priceRate: number; usdExchangeRate: number }

/** Price in the site's billing currency for an amount in official USD. */
export function payPrice(
  usd: number,
  ratio: number,
  rates: PriceRates
): string {
  return stripTrailingZeros(
    formatBillingCurrencyFromUSD(
      (usd * ratio * rates.priceRate) / rates.usdExchangeRate,
      {
        digitsLarge: 4,
        digitsSmall: 6,
        abbreviate: false,
      }
    )
  )
}

export { formatRechargeEquivalenceRate }

/** USD cost of one 2K-in / 1K-out call on the flagship model. */
export function sampleCallUsd(model: PricingModel): number {
  const p = officialPerMillion(model)
  return (p.input * 2000 + p.output * 1000) / 1_000_000
}
