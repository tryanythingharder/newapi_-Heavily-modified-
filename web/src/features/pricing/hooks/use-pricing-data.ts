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
import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'

import { MAGNET_PROVIDERS } from '@/features/home/fridge/providers'
import { useStatus } from '@/hooks/use-status'
import { requireServerSuccess } from '@/lib/server-error-message'

import { getPricing } from '../api'
import type { PricingModel, PricingVendor } from '../types'

const STANDALONE_VENDOR_PATTERNS: {
  pattern: RegExp
  name: string
  icon: string
}[] = [
  { pattern: /^midjourney/i, name: 'Midjourney', icon: 'Midjourney' },
  { pattern: /^flux/i, name: 'Black Forest Labs', icon: 'Flux' },
  { pattern: /^kolors/i, name: 'Kolors', icon: 'Kolors.Color' },
  { pattern: /^krea/i, name: 'Krea', icon: 'Krea' },
  { pattern: /^magi[-_]/i, name: 'Sand.ai', icon: 'Sand' },
  { pattern: /^mimo[-_]/i, name: 'Xiaomi', icon: 'Xiaomi' },
  { pattern: /^happywan/i, name: '阿里巴巴', icon: 'Qwen.Color' },
  { pattern: /^z[-_]?image/i, name: '阿里巴巴', icon: 'Qwen.Color' },
  { pattern: /^nano[-_]?banana/i, name: 'Google', icon: 'Gemini.Color' },
  {
    pattern: /^(seedream|seedance|seed[-_]?tts)/i,
    name: '字节跳动',
    icon: 'Doubao.Color',
  },
]

function inferVendorForModel(
  model: PricingModel,
  vendors: PricingVendor[]
): { name: string; icon?: string; description?: string } | undefined {
  const iconText = (model.icon ?? '').toLowerCase().trim()
  const modelName = model.model_name || ''

  // 1. Try matching an existing vendor from /api/pricing via icon alias or magnet patterns
  if (iconText) {
    const byIcon = vendors.find((v) => {
      const vText = `${v.name} ${v.icon ?? ''}`.toLowerCase()
      const iconRoot = iconText.split('.')[0]
      if (vText.includes(iconRoot)) return true
      const magnet = MAGNET_PROVIDERS.find((p) =>
        p.vendorAliases.some((a) => iconText.includes(a))
      )
      return magnet?.vendorAliases.some((a) => vText.includes(a)) ?? false
    })
    if (byIcon) {
      return {
        name: byIcon.name,
        icon: byIcon.icon || model.icon,
        description: byIcon.description,
      }
    }
  }

  // 2. Try matching an existing vendor via MAGNET_PROVIDERS model pattern
  const magnetMatch = MAGNET_PROVIDERS.find((p) =>
    p.modelPattern.test(modelName)
  )
  if (magnetMatch) {
    const existing = vendors.find((v) => {
      const vText = `${v.name} ${v.icon ?? ''}`.toLowerCase()
      return magnetMatch.vendorAliases.some((a) => vText.includes(a))
    })
    if (existing) {
      return {
        name: existing.name,
        icon: existing.icon || model.icon,
        description: existing.description,
      }
    }
  }

  // 3. Fallback to well-known media/custom vendor patterns (prefer existing vendor if named)
  const standalone = STANDALONE_VENDOR_PATTERNS.find((entry) =>
    entry.pattern.test(modelName)
  )
  if (standalone) {
    const existing = vendors.find(
      (v) => v.name.toLowerCase() === standalone.name.toLowerCase()
    )
    if (existing) {
      return {
        name: existing.name,
        icon: existing.icon || model.icon || standalone.icon,
        description: existing.description,
      }
    }
    return {
      name: standalone.name,
      icon: model.icon || standalone.icon,
    }
  }

  return undefined
}

export function usePricingData(enabled = true) {
  const { status } = useStatus()

  const { data, isLoading, isFetching, dataUpdatedAt, error, refetch } =
    useQuery({
      queryKey: ['pricing'],
      queryFn: async () => requireServerSuccess(await getPricing()),
      staleTime: 5 * 60 * 1000,
      enabled,
    })

  // Ensure rates never reach zero to prevent division errors
  const priceRate = useMemo(
    () => Math.max((status?.price as number) ?? 1, 0.001),
    [status?.price]
  )
  const usdExchangeRate = useMemo(
    () => Math.max((status?.usd_exchange_rate as number) ?? priceRate, 0.001),
    [status?.usd_exchange_rate, priceRate]
  )

  const { models, vendors } = useMemo(() => {
    if (!data?.data || !data?.vendors) {
      return { models: [] as PricingModel[], vendors: [] as PricingVendor[] }
    }

    const vendorMap = new Map(data.vendors.map((v) => [v.id, v]))
    const mergedVendors: PricingVendor[] = [...data.vendors]
    const seenVendorNames = new Set(
      data.vendors.map((v) => v.name.toLowerCase())
    )

    const enrichedModels = data.data.map((model) => {
      const explicit = model.vendor_id
        ? vendorMap.get(model.vendor_id)
        : undefined
      const inferred = explicit
        ? undefined
        : inferVendorForModel(model, mergedVendors)
      const resolvedName = explicit?.name ?? inferred?.name
      const resolvedIcon = explicit?.icon ?? inferred?.icon ?? model.icon
      const resolvedDesc = explicit?.description ?? inferred?.description

      if (resolvedName && !seenVendorNames.has(resolvedName.toLowerCase())) {
        seenVendorNames.add(resolvedName.toLowerCase())
        mergedVendors.push({
          id: -9000 - mergedVendors.length,
          name: resolvedName,
          icon: resolvedIcon,
        })
      }

      return {
        ...model,
        key: model.model_name,
        vendor_name: resolvedName,
        vendor_icon: resolvedIcon,
        vendor_description: resolvedDesc,
        group_ratio: data.group_ratio,
      }
    })

    return { models: enrichedModels, vendors: mergedVendors }
  }, [data])

  return {
    models,
    vendors,
    groupRatio: data?.group_ratio ?? {},
    usableGroup: data?.usable_group ?? {},
    endpointMap: data?.supported_endpoint ?? {},
    autoGroups: data?.auto_groups ?? [],
    modelOrder: data?.model_order,
    isLoading,
    isFetching,
    dataUpdatedAt,
    error,
    refetch,
    priceRate,
    usdExchangeRate,
  }
}
