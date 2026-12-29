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
import { useCallback, useEffect, useMemo } from 'react'

import { getPricing } from '@/features/pricing/api'
import type { PricingModel, PricingVendor } from '@/features/pricing/types'
import { useStatus } from '@/hooks/use-status'
import {
  buildGroupRatioSnapshot,
  buildModelSnapshot,
  diffGroupRatioSnapshots,
  diffModelSnapshots,
  mergeModelChangelog,
  type RawOfficialModelChangelog,
  type UsableGroupInfoMap,
} from '@/lib/model-changelog'
import { useModelUpdatesStore } from '@/stores/model-updates-store'

interface RawPricingResponse {
  data?: PricingModel[]
  vendors?: PricingVendor[]
  group_ratio?: Record<string, number>
  usable_group?: UsableGroupInfoMap
}

export function useModelUpdates(enabled = true) {
  const { status } = useStatus()
  const {
    lastSnapshot,
    lastGroupRatioSnapshot,
    seenFingerprint,
    dismissedUntilDate,
    isDismissedToday: checkDismissedToday,
    seedSnapshotIfEmpty,
    acknowledgeUpdates,
    dismissForToday,
    requestOpenModal,
  } = useModelUpdatesStore()

  const { data: rawPricing, isLoading } = useQuery({
    queryKey: ['pricing-changelog-feed'],
    queryFn: async () => (await getPricing()) as RawPricingResponse,
    enabled,
    staleTime: 1000 * 60 * 5,
    retry: false,
  })

  const models = useMemo<PricingModel[]>(() => {
    const rawModels = Array.isArray(rawPricing?.data) ? rawPricing.data : []
    const vendors = Array.isArray(rawPricing?.vendors) ? rawPricing.vendors : []
    if (vendors.length === 0) return rawModels
    const vendorMap = new Map(vendors.map((v) => [v.id, v]))
    return rawModels.map((m) => {
      const v = m.vendor_id ? vendorMap.get(m.vendor_id) : undefined
      if (!v) return m
      return {
        ...m,
        vendor_name: m.vendor_name || v.name,
        vendor_icon: m.vendor_icon || v.icon,
      }
    })
  }, [rawPricing])

  const currentSnapshot = useMemo(() => buildModelSnapshot(models), [models])
  const currentGroupRatios = useMemo(
    () => buildGroupRatioSnapshot(rawPricing?.group_ratio),
    [rawPricing?.group_ratio]
  )

  // Seed baseline snapshots on very first visit once pricing loads so first-time
  // visitors aren't flooded with false diffs; they still see official changelogs
  // and models with recent created_time.
  useEffect(() => {
    const needsModelSeed = lastSnapshot === null && models.length > 0
    const needsRatioSeed =
      lastGroupRatioSnapshot === null &&
      Object.keys(currentGroupRatios).length > 0
    if (needsModelSeed || needsRatioSeed) {
      seedSnapshotIfEmpty(currentSnapshot, currentGroupRatios)
    }
  }, [
    lastSnapshot,
    lastGroupRatioSnapshot,
    models.length,
    currentSnapshot,
    currentGroupRatios,
    seedSnapshotIfEmpty,
  ])

  const officialEntries = useMemo<RawOfficialModelChangelog[]>(() => {
    const raw = (status as Record<string, unknown> | undefined)
      ?.model_changelogs
    return Array.isArray(raw) ? (raw as RawOfficialModelChangelog[]) : []
  }, [status])

  const { entries, fingerprint } = useMemo(() => {
    if (!enabled) {
      return { entries: [], fingerprint: '' }
    }
    const ready = !isLoading && models.length > 0
    const snapshotDiffs = ready
      ? diffModelSnapshots(
          lastSnapshot,
          models,
          undefined,
          rawPricing?.group_ratio,
          rawPricing?.usable_group
        )
      : []
    const groupRatioDiffs = ready
      ? diffGroupRatioSnapshots(
          lastGroupRatioSnapshot,
          rawPricing?.group_ratio,
          rawPricing?.usable_group
        )
      : []
    return mergeModelChangelog({
      officialEntries,
      snapshotDiffs,
      groupRatioDiffs,
      currentModels: ready ? models : [],
      groupRatio: rawPricing?.group_ratio,
      usableGroup: rawPricing?.usable_group,
    })
  }, [
    enabled,
    isLoading,
    lastSnapshot,
    lastGroupRatioSnapshot,
    models,
    officialEntries,
    rawPricing?.group_ratio,
    rawPricing?.usable_group,
  ])

  const hasUnread = Boolean(
    fingerprint && entries.length > 0 && fingerprint !== seenFingerprint
  )
  const unreadCount = hasUnread ? entries.length : 0
  const isDismissedToday = Boolean(dismissedUntilDate) && checkDismissedToday()

  const acknowledge = useCallback(() => {
    acknowledgeUpdates(currentSnapshot, fingerprint, currentGroupRatios)
  }, [acknowledgeUpdates, currentSnapshot, fingerprint, currentGroupRatios])

  return {
    entries,
    loading: isLoading,
    hasUnread,
    unreadCount,
    isDismissedToday,
    acknowledge,
    dismissForToday,
    requestOpenModal,
  }
}
