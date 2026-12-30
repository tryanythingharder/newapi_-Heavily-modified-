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
import { formatGroupDisplayLabel } from '@/features/home/fridge/provider-data'
import {
  getCurrentTimePricingTiers,
  parseTiersFromExpr,
} from '@/features/pricing/lib/billing-expr'
import type { PricingModel } from '@/features/pricing/types'

export type ModelChangeType =
  | 'new'
  | 'price_drop'
  | 'group_ratio_drop'
  | 'price_up'
  | 'group_ratio_up'
  | 'deprecated'
  | 'group_update'

export type ModelChangeSectionKey =
  | 'new'
  | 'price_drop'
  | 'group_ratio_drop'
  | 'group_update'
  | 'price_adjust'
  | 'deprecated'

export interface ModelSnapshotEntry {
  /** Quota type: 0 = token ratio, 1 = per request */
  q: number
  /** Model ratio (input) */
  mr: number
  /** Completion ratio */
  cr: number
  /** Fixed price per request */
  mp: number
  /** Sorted enabled groups */
  g: string[]
  /** Optional dynamic billing expression */
  be?: string
}

export type ModelSnapshotMap = Record<string, ModelSnapshotEntry>
export type GroupRatioSnapshotMap = Record<string, number>
export type UsableGroupInfoMap = Record<
  string,
  { desc?: string; ratio?: number }
>

export interface RawOfficialModelChangelog {
  id?: string | number
  model_name?: string
  group_name?: string
  group_key?: string
  change_type?: string
  summary?: string
  publishDate?: string
  publish_date?: string
  old_price?: string
  new_price?: string
  old_ratio?: number
  new_ratio?: number
  delta_pct?: number
  added_groups?: string[]
  highlight?: boolean
}

export interface GroupUpdateModelItem {
  modelName: string
  icon?: string
  vendorName?: string
  /** Effective price after applying this group's billing multiplier */
  priceText?: string
  /** Official 1× base price when the group multiplier is not 1 */
  basePriceText?: string
  /** True when this model was newly added to the group in the current diff */
  newlyAdded?: boolean
}

export interface ModelChangelogEntry {
  id: string
  /** Model ID for model changes, or group display/key for group changes */
  modelName: string
  changeType: ModelChangeType
  targetKind: 'model' | 'group'
  groupKey?: string
  groupLabel?: string
  summary?: string
  oldPriceText?: string
  newPriceText?: string
  /** Base 1× official price when a non-1× group multiplier is applied */
  basePriceText?: string
  /** Applied group billing multiplier for model or group display */
  appliedGroupRatio?: number
  /** Count of enabled public groups for this model */
  enabledGroupCount?: number
  deltaPct?: number
  addedGroups?: string[]
  /** Models enabled in this group (used by expandable group cards in briefing modal) */
  groupModels?: GroupUpdateModelItem[]
  publishDate?: string
  icon?: string
  vendorName?: string
  tags?: string
  source: 'official' | 'snapshot' | 'created_time'
  /** Whether the model/group still exists in current /api/pricing catalog */
  available: boolean
}

export interface CategorizedModelChangelogSection {
  key: ModelChangeSectionKey
  entries: ModelChangelogEntry[]
}

export const MODEL_CHANGE_SECTION_ORDER: readonly ModelChangeSectionKey[] = [
  'new',
  'price_drop',
  'group_ratio_drop',
  'group_update',
  'price_adjust',
  'deprecated',
] as const

const NEW_MODEL_WINDOW_DAYS = 14
const DAY_MS = 24 * 60 * 60 * 1000

/** Map any fine-grained changeType to its UI section bucket. */
export function getChangeSectionKey(
  changeType: ModelChangeType
): ModelChangeSectionKey {
  switch (changeType) {
    case 'new':
      return 'new'
    case 'price_drop':
      return 'price_drop'
    case 'group_ratio_drop':
      return 'group_ratio_drop'
    case 'group_update':
      return 'group_update'
    case 'price_up':
    case 'group_ratio_up':
      return 'price_adjust'
    case 'deprecated':
      return 'deprecated'
  }
}

/** Group changelog entries into ordered, non-empty sections. */
export function groupModelChangelogEntries(
  entries: ModelChangelogEntry[]
): CategorizedModelChangelogSection[] {
  const buckets = new Map<ModelChangeSectionKey, ModelChangelogEntry[]>()
  for (const key of MODEL_CHANGE_SECTION_ORDER) {
    buckets.set(key, [])
  }
  for (const entry of entries) {
    const sectionKey = getChangeSectionKey(entry.changeType)
    buckets.get(sectionKey)?.push(entry)
  }
  const sections: CategorizedModelChangelogSection[] = []
  for (const key of MODEL_CHANGE_SECTION_ORDER) {
    const items = buckets.get(key)
    if (items && items.length > 0) {
      sections.push({ key, entries: items })
    }
  }
  return sections
}

/** Normalize Unix seconds or milliseconds timestamp to ms. */
export function normalizeTimestampMs(ts?: number | null): number | null {
  if (typeof ts !== 'number' || !Number.isFinite(ts) || ts <= 0) return null
  return ts < 1e12 ? ts * 1000 : ts
}

/** Check whether a model was created within the recent launch window. */
export function isRecentModel(
  model: Pick<PricingModel, 'created_time'>,
  nowMs = Date.now(),
  windowDays = NEW_MODEL_WINDOW_DAYS
): boolean {
  const createdMs = normalizeTimestampMs(model.created_time)
  if (createdMs === null) return false
  const ageMs = nowMs - createdMs
  return ageMs >= -DAY_MS && ageMs <= windowDays * DAY_MS
}

/** Build a compact, deterministic snapshot map from /api/pricing models. */
export function buildModelSnapshot(models: PricingModel[]): ModelSnapshotMap {
  const map: ModelSnapshotMap = {}
  for (const m of models) {
    if (!m.model_name) continue
    map[m.model_name] = {
      q: m.quota_type ?? 0,
      mr: Number(m.model_ratio) || 0,
      cr: Number(m.completion_ratio) || 0,
      mp: Number(m.model_price) || 0,
      g: [...(m.enable_groups || [])].sort(),
      ...(m.billing_expr ? { be: m.billing_expr.trim() } : {}),
    }
  }
  return map
}

/** Build a deterministic map of positive group multipliers from /api/pricing. */
export function buildGroupRatioSnapshot(
  groupRatio?: Record<string, number> | null
): GroupRatioSnapshotMap {
  const map: GroupRatioSnapshotMap = {}
  if (!groupRatio) return map
  for (const [key, val] of Object.entries(groupRatio)) {
    const n = Number(val)
    if (key && Number.isFinite(n) && n > 0) {
      map[key] = n
    }
  }
  return map
}

function formatRatioMultiplier(ratio: number): string {
  const rounded = Number(ratio.toFixed(4))
  return `×${rounded}`
}

function formatUsdAmount(value: number, isRequest = false): string {
  const digits = isRequest || (value > 0 && value < 0.01) ? 4 : 3
  return `$${Number(value.toFixed(digits))}`
}

interface ResolvedGroupPricing {
  groupKey: string
  groupLabel: string
  ratio: number
  groupCount: number
}

function resolveGroupRatioValue(
  groupKey: string,
  groupRatio?: Record<string, number> | null,
  usableGroup?: UsableGroupInfoMap | null
): number | null {
  const fromMap = groupRatio?.[groupKey]
  if (typeof fromMap === 'number' && Number.isFinite(fromMap) && fromMap > 0) {
    return fromMap
  }
  const fromUsable = usableGroup?.[groupKey]?.ratio
  if (
    typeof fromUsable === 'number' &&
    Number.isFinite(fromUsable) &&
    fromUsable > 0
  ) {
    return fromUsable
  }
  return null
}

function resolveModelGroupPricing(
  enableGroups?: string[] | null,
  groupRatio?: Record<string, number> | null,
  usableGroup?: UsableGroupInfoMap | null,
  preferredGroupKey?: string
): ResolvedGroupPricing | null {
  const rawGroups = [
    ...new Set((enableGroups || []).map((g) => g.trim()).filter(Boolean)),
  ].filter((g) => g !== 'auto')

  const publicGroups =
    usableGroup && Object.keys(usableGroup).length > 0
      ? rawGroups.filter((g) => Object.hasOwn(usableGroup, g))
      : rawGroups
  const candidates = publicGroups.length > 0 ? publicGroups : rawGroups

  const scored: { key: string; ratio: number }[] = []
  for (const key of candidates) {
    const ratio = resolveGroupRatioValue(key, groupRatio, usableGroup)
    if (ratio !== null) {
      scored.push({ key, ratio })
    }
  }

  if (preferredGroupKey) {
    const preferredRatio = resolveGroupRatioValue(
      preferredGroupKey,
      groupRatio,
      usableGroup
    )
    if (preferredRatio !== null) {
      return {
        groupKey: preferredGroupKey,
        groupLabel: formatGroupDisplayLabel(
          preferredGroupKey,
          usableGroup?.[preferredGroupKey]?.desc
        ),
        ratio: preferredRatio,
        groupCount: Math.max(scored.length, 1),
      }
    }
  }

  if (scored.length === 0) return null
  scored.sort((a, b) => a.ratio - b.ratio || a.key.localeCompare(b.key))
  const best = scored[0]
  return {
    groupKey: best.key,
    groupLabel: formatGroupDisplayLabel(
      best.key,
      usableGroup?.[best.key]?.desc
    ),
    ratio: best.ratio,
    groupCount: scored.length,
  }
}

function resolveSnapshotTierPrices(entry: ModelSnapshotEntry): {
  input: number
  output: number
  fixedRequest?: number
} | null {
  if (!entry.be) return null
  const tiers =
    getCurrentTimePricingTiers(entry.be, new Date()) ??
    parseTiersFromExpr(entry.be)
  if (!tiers.length) return null
  const tokenTier = tiers.find(
    (tier) =>
      tier.billingUnit !== 'request' &&
      (typeof tier.inputPrice === 'number' ||
        typeof tier.outputPrice === 'number')
  )
  if (tokenTier) {
    const input = Number(tokenTier.inputPrice ?? 0)
    const output = Number(tokenTier.outputPrice ?? tokenTier.inputPrice ?? 0)
    return { input, output }
  }
  const reqTier = tiers.find(
    (tier) =>
      tier.billingUnit === 'request' && typeof tier.fixedPrice === 'number'
  )
  if (reqTier && typeof reqTier.fixedPrice === 'number') {
    return { input: 0, output: 0, fixedRequest: reqTier.fixedPrice }
  }
  return null
}

function formatSimpleUsdPrice(entry: ModelSnapshotEntry, ratio = 1): string {
  const mult = Number.isFinite(ratio) && ratio > 0 ? ratio : 1
  const tiered = resolveSnapshotTierPrices(entry)
  if (tiered) {
    if (tiered.fixedRequest != null) {
      return `${formatUsdAmount(tiered.fixedRequest * mult, true)}/req`
    }
    return `${formatUsdAmount(tiered.input * mult)} / ${formatUsdAmount(tiered.output * mult)}`
  }
  if (entry.q === 1 || entry.mp > 0) {
    return `${formatUsdAmount(entry.mp * mult, true)}/req`
  }
  // Task-usage dynamic expressions (e.g. u("seconds") * 5.6) should not display
  // the legacy fallback model_ratio sentinel (such as 37.5 -> $75/M).
  if (entry.be && /\bu\s*\(/.test(entry.be)) {
    return ''
  }
  // Standard new-api base: model_ratio * 2 = USD per 1M input tokens
  const inputPer1M = entry.mr * 2 * mult
  const outputPer1M = inputPer1M * (entry.cr || 1)
  return `${formatUsdAmount(inputPer1M)} / ${formatUsdAmount(outputPer1M)}`
}

function buildEffectivePriceFields(
  snap: ModelSnapshotEntry,
  enableGroups?: string[] | null,
  groupRatio?: Record<string, number> | null,
  usableGroup?: UsableGroupInfoMap | null,
  preferredGroupKey?: string
): {
  newPriceText: string
  basePriceText?: string
  groupKey?: string
  groupLabel?: string
  appliedGroupRatio?: number
  enabledGroupCount?: number
} {
  const resolved = resolveModelGroupPricing(
    enableGroups,
    groupRatio,
    usableGroup,
    preferredGroupKey
  )
  const ratio = resolved?.ratio ?? 1
  const effectiveText = formatSimpleUsdPrice(snap, ratio)
  const baseText = formatSimpleUsdPrice(snap, 1)
  const hasMultiplierDiff =
    Boolean(effectiveText) &&
    Boolean(baseText) &&
    Math.abs(ratio - 1) > 1e-6 &&
    effectiveText !== baseText
  return {
    newPriceText: effectiveText,
    ...(hasMultiplierDiff ? { basePriceText: baseText } : {}),
    ...(resolved
      ? {
          groupKey: resolved.groupKey,
          groupLabel: resolved.groupLabel,
          appliedGroupRatio: resolved.ratio,
          enabledGroupCount: resolved.groupCount,
        }
      : {}),
  }
}

function primaryCostScore(entry: ModelSnapshotEntry): number {
  const tiered = resolveSnapshotTierPrices(entry)
  if (tiered) {
    if (tiered.fixedRequest != null) return tiered.fixedRequest
    return tiered.input
  }
  if (entry.q === 1 || entry.mp > 0) return entry.mp
  return entry.mr * 2
}

/** Compare a previous group ratio snapshot against live group ratios. */
export function diffGroupRatioSnapshots(
  prevRatios: GroupRatioSnapshotMap | null,
  currentRatios?: Record<string, number> | null,
  usableGroup?: UsableGroupInfoMap | null,
  nowMs = Date.now()
): ModelChangelogEntry[] {
  if (!prevRatios || Object.keys(prevRatios).length === 0) return []
  const next = buildGroupRatioSnapshot(currentRatios)
  if (Object.keys(next).length === 0) return []

  const nowIso = new Date(nowMs).toISOString()
  const changes: ModelChangelogEntry[] = []

  for (const [groupKey, nextRatio] of Object.entries(next)) {
    const prevRatio = prevRatios[groupKey]
    if (!prevRatio || prevRatio <= 0) continue
    if (Math.abs(nextRatio - prevRatio) < 1e-6) continue

    const deltaPct = Math.round(((nextRatio - prevRatio) / prevRatio) * 100)
    const isDrop = nextRatio < prevRatio
    const groupLabel = formatGroupDisplayLabel(
      groupKey,
      usableGroup?.[groupKey]?.desc
    )

    changes.push({
      id: `snap:group-ratio:${groupKey}:${prevRatio}->${nextRatio}`,
      modelName: groupLabel,
      changeType: isDrop ? 'group_ratio_drop' : 'group_ratio_up',
      targetKind: 'group',
      groupKey,
      groupLabel,
      appliedGroupRatio: nextRatio,
      oldPriceText: formatRatioMultiplier(prevRatio),
      newPriceText: formatRatioMultiplier(nextRatio),
      deltaPct,
      publishDate: nowIso,
      source: 'snapshot',
      available: true,
    })
  }

  return changes
}

/** Compare a previous snapshot against the live catalog to detect model updates. */
export function diffModelSnapshots(
  prev: ModelSnapshotMap | null,
  currentModels: PricingModel[],
  nowMs = Date.now(),
  groupRatio?: Record<string, number> | null,
  usableGroup?: UsableGroupInfoMap | null
): ModelChangelogEntry[] {
  if (!prev || Object.keys(prev).length === 0) return []

  const nowIso = new Date(nowMs).toISOString()
  const currentByName = new Map<string, PricingModel>()
  for (const m of currentModels) {
    if (m.model_name) currentByName.set(m.model_name, m)
  }

  const next = buildModelSnapshot(currentModels)
  const changes: ModelChangelogEntry[] = []

  // 1. Newly added, repriced, or group-expanded models
  for (const [name, curSnap] of Object.entries(next)) {
    const model = currentByName.get(name)
    const oldSnap = prev[name]

    if (!oldSnap) {
      const priceFields = buildEffectivePriceFields(
        curSnap,
        model?.enable_groups ?? curSnap.g,
        groupRatio,
        usableGroup
      )
      changes.push({
        id: `snap:new:${name}`,
        modelName: name,
        changeType: 'new',
        targetKind: 'model',
        ...priceFields,
        publishDate: nowIso,
        icon: model?.icon || model?.vendor_icon,
        vendorName: model?.vendor_name,
        tags: model?.tags,
        source: 'snapshot',
        available: true,
      })
      continue
    }

    const oldScore = primaryCostScore(oldSnap)
    const curScore = primaryCostScore(curSnap)
    const priceChanged =
      oldSnap.q !== curSnap.q ||
      Math.abs(oldScore - curScore) > 1e-6 ||
      Math.abs(oldSnap.cr - curSnap.cr) > 1e-6 ||
      (oldSnap.be || '') !== (curSnap.be || '')

    if (priceChanged && oldScore > 0 && curScore > 0) {
      const pct = Math.round(((curScore - oldScore) / oldScore) * 100)
      const isDrop = curScore < oldScore
      const resolved = resolveModelGroupPricing(
        model?.enable_groups ?? curSnap.g,
        groupRatio,
        usableGroup
      )
      const ratio = resolved?.ratio ?? 1
      changes.push({
        id: `snap:price:${name}:${curScore}:${curSnap.cr}`,
        modelName: name,
        changeType: isDrop ? 'price_drop' : 'price_up',
        targetKind: 'model',
        oldPriceText: formatSimpleUsdPrice(oldSnap, ratio),
        newPriceText: formatSimpleUsdPrice(curSnap, ratio),
        ...(resolved
          ? {
              groupKey: resolved.groupKey,
              groupLabel: resolved.groupLabel,
              appliedGroupRatio: resolved.ratio,
              enabledGroupCount: resolved.groupCount,
            }
          : {}),
        deltaPct: pct,
        publishDate: nowIso,
        icon: model?.icon || model?.vendor_icon,
        vendorName: model?.vendor_name,
        tags: model?.tags,
        source: 'snapshot',
        available: true,
      })
      continue
    }

    const prevGroups = new Set(oldSnap.g)
    const addedGroups = curSnap.g.filter((g) => !prevGroups.has(g))
    if (addedGroups.length > 0) {
      changes.push({
        id: `snap:group:${name}:${addedGroups.join(',')}`,
        modelName: name,
        changeType: 'group_update',
        targetKind: 'model',
        addedGroups,
        publishDate: nowIso,
        icon: model?.icon || model?.vendor_icon,
        vendorName: model?.vendor_name,
        tags: model?.tags,
        source: 'snapshot',
        available: true,
      })
    }
  }

  // 2. Removed / offline models
  for (const name of Object.keys(prev)) {
    if (!next[name]) {
      changes.push({
        id: `snap:removed:${name}`,
        modelName: name,
        changeType: 'deprecated',
        targetKind: 'model',
        publishDate: nowIso,
        source: 'snapshot',
        available: false,
      })
    }
  }

  return changes
}

function normalizeChangeType(raw?: string): ModelChangeType {
  switch (raw) {
    case 'price_drop':
      return 'price_drop'
    case 'group_ratio_drop':
      return 'group_ratio_drop'
    case 'group_ratio_up':
      return 'group_ratio_up'
    case 'price_change':
    case 'price_up':
      return 'price_up'
    case 'deprecated':
      return 'deprecated'
    case 'group_update':
      return 'group_update'
    default:
      return 'new'
  }
}

function buildGroupModelItems(
  groupKey: string,
  ratio: number,
  currentModels: PricingModel[],
  newlyAddedModelNames?: Set<string>
): GroupUpdateModelItem[] {
  const items: GroupUpdateModelItem[] = []
  for (const m of currentModels) {
    if (!m.model_name || !m.enable_groups?.includes(groupKey)) continue
    const snap = buildModelSnapshot([m])[m.model_name]
    const priceText = snap ? formatSimpleUsdPrice(snap, ratio) : ''
    const baseText = snap ? formatSimpleUsdPrice(snap, 1) : ''
    const hasDiff =
      Boolean(priceText) &&
      Boolean(baseText) &&
      Math.abs(ratio - 1) > 1e-6 &&
      priceText !== baseText
    items.push({
      modelName: m.model_name,
      icon: m.icon || m.vendor_icon,
      vendorName: m.vendor_name,
      ...(priceText ? { priceText } : {}),
      ...(hasDiff ? { basePriceText: baseText } : {}),
      ...(newlyAddedModelNames?.has(m.model_name) ? { newlyAdded: true } : {}),
    })
  }
  items.sort((a, b) => {
    if (Boolean(a.newlyAdded) !== Boolean(b.newlyAdded)) {
      return a.newlyAdded ? -1 : 1
    }
    return a.modelName.localeCompare(b.modelName)
  })
  return items
}

/** Merge official admin changelogs, model/group snapshot diffs, and recently created models. */
export function getModelChangelogEntrySignature(
  entry: Pick<ModelChangelogEntry, 'id' | 'summary' | 'newPriceText'>
): string {
  return `${entry.id}|${entry.summary ?? ''}|${entry.newPriceText ?? ''}`
}

export function mergeModelChangelog(params: {
  officialEntries?: RawOfficialModelChangelog[]
  snapshotDiffs: ModelChangelogEntry[]
  groupRatioDiffs?: ModelChangelogEntry[]
  currentModels: PricingModel[]
  groupRatio?: Record<string, number> | null
  usableGroup?: UsableGroupInfoMap | null
  nowMs?: number
  newWindowDays?: number
}): {
  entries: ModelChangelogEntry[]
  fingerprint: string
} {
  const nowMs = params.nowMs ?? Date.now()
  const windowDays = params.newWindowDays ?? NEW_MODEL_WINDOW_DAYS
  const byName = new Map<string, PricingModel>()
  for (const m of params.currentModels) {
    if (m.model_name) byName.set(m.model_name, m)
  }

  const seenKeys = new Set<string>()
  const merged: ModelChangelogEntry[] = []

  // Priority 1: Official admin-curated model & group ratio changelog entries
  for (const raw of params.officialEntries || []) {
    const changeType = normalizeChangeType(raw.change_type)
    const isGroupRatio =
      changeType === 'group_ratio_drop' || changeType === 'group_ratio_up'
    const isGroupTarget =
      isGroupRatio ||
      (changeType === 'group_update' &&
        Boolean((raw.group_key || raw.group_name || '').trim()) &&
        !(raw.model_name || '').trim())

    const rawGroupKey = (raw.group_key || raw.group_name || '').trim()
    const rawModelName = (raw.model_name || '').trim()
    const resolvedGroupKey = isGroupTarget
      ? rawGroupKey || rawModelName
      : rawGroupKey || undefined
    const resolvedGroupLabel = resolvedGroupKey
      ? formatGroupDisplayLabel(
          resolvedGroupKey,
          params.usableGroup?.[resolvedGroupKey]?.desc || raw.group_name
        )
      : undefined
    const displayName = isGroupTarget
      ? resolvedGroupLabel || rawModelName
      : rawModelName

    if (!displayName) continue
    const dedupeKey = `${isGroupTarget ? resolvedGroupKey || displayName : displayName}:${changeType}`
    if (seenKeys.has(dedupeKey)) continue
    seenKeys.add(dedupeKey)

    const live = !isGroupTarget ? byName.get(displayName) : undefined
    const oldPriceText =
      raw.old_price?.trim() ||
      (typeof raw.old_ratio === 'number' && raw.old_ratio > 0
        ? formatRatioMultiplier(raw.old_ratio)
        : undefined)
    let newPriceText =
      raw.new_price?.trim() ||
      (typeof raw.new_ratio === 'number' && raw.new_ratio > 0
        ? formatRatioMultiplier(raw.new_ratio)
        : undefined)
    let basePriceText: string | undefined
    let appliedGroupRatio: number | undefined
    let enabledGroupCount: number | undefined
    let finalGroupKey = resolvedGroupKey
    let finalGroupLabel = resolvedGroupLabel
    let groupModels: GroupUpdateModelItem[] | undefined

    if (isGroupTarget && resolvedGroupKey) {
      const liveRatio =
        (typeof raw.new_ratio === 'number' && raw.new_ratio > 0
          ? raw.new_ratio
          : null) ??
        resolveGroupRatioValue(
          resolvedGroupKey,
          params.groupRatio,
          params.usableGroup
        )
      if (liveRatio !== null) {
        appliedGroupRatio = liveRatio
        if (!newPriceText) newPriceText = formatRatioMultiplier(liveRatio)
      }
      const items = buildGroupModelItems(
        resolvedGroupKey,
        liveRatio ?? 1,
        params.currentModels
      )
      if (items.length > 0) groupModels = items
    } else if (
      !isGroupTarget &&
      !newPriceText &&
      live &&
      changeType === 'new'
    ) {
      const liveSnap = buildModelSnapshot([live])[live.model_name]
      if (liveSnap) {
        const effective = buildEffectivePriceFields(
          liveSnap,
          live.enable_groups,
          params.groupRatio,
          params.usableGroup,
          resolvedGroupKey
        )
        newPriceText = effective.newPriceText || undefined
        basePriceText = effective.basePriceText
        appliedGroupRatio = effective.appliedGroupRatio
        enabledGroupCount = effective.enabledGroupCount
        finalGroupKey = finalGroupKey ?? effective.groupKey
        finalGroupLabel = finalGroupLabel ?? effective.groupLabel
      }
    }

    let deltaPct =
      typeof raw.delta_pct === 'number' && Number.isFinite(raw.delta_pct)
        ? Math.round(raw.delta_pct)
        : undefined
    if (
      deltaPct === undefined &&
      typeof raw.old_ratio === 'number' &&
      typeof raw.new_ratio === 'number' &&
      raw.old_ratio > 0
    ) {
      deltaPct = Math.round(
        ((raw.new_ratio - raw.old_ratio) / raw.old_ratio) * 100
      )
    }

    const publishDate = raw.publish_date || raw.publishDate
    const addedGroups = Array.isArray(raw.added_groups)
      ? raw.added_groups.filter(Boolean)
      : undefined

    merged.push({
      id: `official:${raw.id ?? `${displayName}:${publishDate ?? ''}:${changeType}`}`,
      modelName: displayName,
      changeType,
      targetKind: isGroupTarget ? 'group' : 'model',
      groupKey: finalGroupKey,
      groupLabel: finalGroupLabel,
      summary: raw.summary?.trim() || undefined,
      oldPriceText,
      newPriceText,
      basePriceText,
      appliedGroupRatio,
      enabledGroupCount,
      deltaPct,
      addedGroups,
      groupModels,
      publishDate,
      icon: live?.icon || live?.vendor_icon,
      vendorName: live?.vendor_name,
      tags: live?.tags,
      source: 'official',
      available: isGroupTarget ? true : Boolean(live),
    })
  }

  // Priority 2: Client group-ratio snapshot diff entries (enriched with group models)
  for (const diff of params.groupRatioDiffs || []) {
    const dedupeKey = `${diff.groupKey || diff.modelName}:${diff.changeType}`
    if (seenKeys.has(dedupeKey)) continue
    seenKeys.add(dedupeKey)
    const ratio =
      diff.appliedGroupRatio ??
      (diff.groupKey
        ? resolveGroupRatioValue(
            diff.groupKey,
            params.groupRatio,
            params.usableGroup
          )
        : null)
    const items = diff.groupKey
      ? buildGroupModelItems(diff.groupKey, ratio ?? 1, params.currentModels)
      : []
    merged.push({
      ...diff,
      ...(ratio !== null ? { appliedGroupRatio: ratio } : {}),
      ...(items.length > 0 ? { groupModels: items } : {}),
    })
  }

  // Priority 3: Client model snapshot diff entries.
  // Aggregate `group_update` diffs by group key so newly opened groups appear as
  // group cards (name + multiplier + expandable model list) instead of repeating
  // one row per model.
  const addedModelsByGroup = new Map<
    string,
    { modelNames: Set<string>; publishDate?: string }
  >()
  for (const diff of params.snapshotDiffs) {
    if (
      diff.changeType === 'group_update' &&
      diff.addedGroups &&
      diff.addedGroups.length > 0
    ) {
      for (const rawGroup of diff.addedGroups) {
        const groupKey = rawGroup.trim()
        if (!groupKey || groupKey === 'auto') continue
        let bucket = addedModelsByGroup.get(groupKey)
        if (!bucket) {
          bucket = { modelNames: new Set(), publishDate: diff.publishDate }
          addedModelsByGroup.set(groupKey, bucket)
        }
        bucket.modelNames.add(diff.modelName)
      }
      continue
    }
    const dedupeKey = `${diff.modelName}:${diff.changeType}`
    if (seenKeys.has(dedupeKey)) continue
    seenKeys.add(dedupeKey)
    merged.push(diff)
  }

  const aggregatedGroups = [...addedModelsByGroup.entries()]
    .map(([groupKey, info]) => {
      const ratio = resolveGroupRatioValue(
        groupKey,
        params.groupRatio,
        params.usableGroup
      )
      return { groupKey, ratio, info }
    })
    .sort((a, b) => {
      const ra = a.ratio ?? Number.POSITIVE_INFINITY
      const rb = b.ratio ?? Number.POSITIVE_INFINITY
      return ra - rb || a.groupKey.localeCompare(b.groupKey)
    })

  for (const { groupKey, ratio, info } of aggregatedGroups) {
    const dedupeKey = `${groupKey}:group_update`
    if (seenKeys.has(dedupeKey)) continue
    seenKeys.add(dedupeKey)

    const rawDesc = params.usableGroup?.[groupKey]?.desc?.trim()
    const groupLabel = formatGroupDisplayLabel(groupKey, rawDesc)
    const summary = rawDesc && rawDesc !== groupLabel ? rawDesc : undefined
    const effectiveRatio = ratio ?? 1
    let groupModels = buildGroupModelItems(
      groupKey,
      effectiveRatio,
      params.currentModels,
      info.modelNames
    )
    if (groupModels.length === 0) {
      groupModels = [...info.modelNames]
        .sort((a, b) => a.localeCompare(b))
        .map((modelName) => ({ modelName, newlyAdded: true }))
    }

    const sortedAdded = [...info.modelNames].sort((a, b) => a.localeCompare(b))
    merged.push({
      id: `snap:group-new:${groupKey}:${sortedAdded.join(',')}`,
      modelName: groupLabel,
      changeType: 'group_update',
      targetKind: 'group',
      groupKey,
      groupLabel,
      summary,
      newPriceText: ratio !== null ? formatRatioMultiplier(ratio) : undefined,
      appliedGroupRatio: ratio ?? undefined,
      groupModels,
      publishDate: info.publishDate,
      source: 'snapshot',
      available: true,
    })
  }

  // Priority 4: Recently created models based on backend created_time
  const recentModels = params.currentModels
    .filter((m) => isRecentModel(m, nowMs, windowDays))
    .sort((a, b) => (b.created_time ?? 0) - (a.created_time ?? 0))
    .slice(0, 12)

  for (const m of recentModels) {
    const dedupeKey = `${m.model_name}:new`
    if (seenKeys.has(dedupeKey)) continue
    seenKeys.add(dedupeKey)
    const createdMs = normalizeTimestampMs(m.created_time)
    const snap = buildModelSnapshot([m])[m.model_name]
    const priceFields = snap
      ? buildEffectivePriceFields(
          snap,
          m.enable_groups,
          params.groupRatio,
          params.usableGroup
        )
      : undefined
    merged.push({
      id: `created:${m.model_name}:${m.created_time ?? 0}`,
      modelName: m.model_name,
      changeType: 'new',
      targetKind: 'model',
      summary: m.description?.trim() || undefined,
      ...priceFields,
      publishDate: createdMs ? new Date(createdMs).toISOString() : undefined,
      icon: m.icon || m.vendor_icon,
      vendorName: m.vendor_name,
      tags: m.tags,
      source: 'created_time',
      available: true,
    })
  }

  const fingerprint = merged
    .map((e) => getModelChangelogEntrySignature(e))
    .join(';')

  return { entries: merged, fingerprint }
}
