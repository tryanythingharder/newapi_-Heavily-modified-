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
import type { PricingModel } from '@/features/pricing/types'

export type ModelChangeType =
  | 'new'
  | 'price_drop'
  | 'price_up'
  | 'deprecated'
  | 'group_update'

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

export interface RawOfficialModelChangelog {
  id?: string | number
  model_name?: string
  change_type?: string
  summary?: string
  publishDate?: string
  old_price?: string
  new_price?: string
  highlight?: boolean
}

export interface ModelChangelogEntry {
  id: string
  modelName: string
  changeType: ModelChangeType
  summary?: string
  oldPriceText?: string
  newPriceText?: string
  deltaPct?: number
  addedGroups?: string[]
  publishDate?: string
  icon?: string
  vendorName?: string
  tags?: string
  source: 'official' | 'snapshot' | 'created_time'
  /** Whether the model still exists in current /api/pricing catalog */
  available: boolean
}

const NEW_MODEL_WINDOW_DAYS = 14
const DAY_MS = 24 * 60 * 60 * 1000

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

function formatSimpleUsdPrice(entry: ModelSnapshotEntry): string {
  if (entry.q === 1 || entry.mp > 0) {
    return `$${Number(entry.mp.toFixed(4))}/req`
  }
  // Standard new-api base: model_ratio * 2 = USD per 1M input tokens
  const inputPer1M = entry.mr * 2
  const outputPer1M = inputPer1M * (entry.cr || 1)
  return `$${Number(inputPer1M.toFixed(3))} / $${Number(outputPer1M.toFixed(3))}`
}

function primaryCostScore(entry: ModelSnapshotEntry): number {
  if (entry.q === 1 || entry.mp > 0) return entry.mp
  return entry.mr * 2
}

/** Compare a previous snapshot against the live catalog to detect model updates. */
export function diffModelSnapshots(
  prev: ModelSnapshotMap | null,
  currentModels: PricingModel[],
  nowMs = Date.now()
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
      changes.push({
        id: `snap:new:${name}`,
        modelName: name,
        changeType: 'new',
        newPriceText: formatSimpleUsdPrice(curSnap),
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
      changes.push({
        id: `snap:price:${name}:${curScore}:${curSnap.cr}`,
        modelName: name,
        changeType: isDrop ? 'price_drop' : 'price_up',
        oldPriceText: formatSimpleUsdPrice(oldSnap),
        newPriceText: formatSimpleUsdPrice(curSnap),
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

/** Merge official admin changelogs, snapshot diffs, and recently created models. */
export function mergeModelChangelog(params: {
  officialEntries?: RawOfficialModelChangelog[]
  snapshotDiffs: ModelChangelogEntry[]
  currentModels: PricingModel[]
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

  // Priority 1: Official admin-curated model changelog entries
  for (const raw of params.officialEntries || []) {
    const modelName = (raw.model_name || '').trim()
    if (!modelName) continue
    const changeType = normalizeChangeType(raw.change_type)
    const dedupeKey = `${modelName}:${changeType}`
    if (seenKeys.has(dedupeKey)) continue
    seenKeys.add(dedupeKey)
    const live = byName.get(modelName)
    merged.push({
      id: `official:${raw.id ?? `${modelName}:${raw.publishDate ?? ''}:${changeType}`}`,
      modelName,
      changeType,
      summary: raw.summary?.trim() || undefined,
      oldPriceText: raw.old_price?.trim() || undefined,
      newPriceText: raw.new_price?.trim() || undefined,
      publishDate: raw.publishDate,
      icon: live?.icon || live?.vendor_icon,
      vendorName: live?.vendor_name,
      tags: live?.tags,
      source: 'official',
      available: Boolean(live),
    })
  }

  // Priority 2: Client snapshot diff entries (new / price change / deprecated / group)
  for (const diff of params.snapshotDiffs) {
    const dedupeKey = `${diff.modelName}:${diff.changeType}`
    if (seenKeys.has(dedupeKey)) continue
    seenKeys.add(dedupeKey)
    merged.push(diff)
  }

  // Priority 3: Recently created models based on backend created_time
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
    merged.push({
      id: `created:${m.model_name}:${m.created_time ?? 0}`,
      modelName: m.model_name,
      changeType: 'new',
      summary: m.description?.trim() || undefined,
      newPriceText: snap ? formatSimpleUsdPrice(snap) : undefined,
      publishDate: createdMs ? new Date(createdMs).toISOString() : undefined,
      icon: m.icon || m.vendor_icon,
      vendorName: m.vendor_name,
      tags: m.tags,
      source: 'created_time',
      available: true,
    })
  }

  const fingerprint = merged
    .map((e) => `${e.id}|${e.summary ?? ''}|${e.newPriceText ?? ''}`)
    .join(';')

  return { entries: merged, fingerprint }
}
