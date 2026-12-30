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
import { describe, expect, it } from 'vitest'

import type { PricingModel } from '@/features/pricing/types'

import {
  buildGroupRatioSnapshot,
  buildModelSnapshot,
  diffGroupRatioSnapshots,
  diffModelSnapshots,
  groupModelChangelogEntries,
  isRecentModel,
  mergeModelChangelog,
} from '../model-changelog'

function makeModel(overrides: Partial<PricingModel>): PricingModel {
  return {
    id: 1,
    model_name: 'claude-sonnet-4.5',
    quota_type: 0,
    model_ratio: 1.5,
    completion_ratio: 5,
    enable_groups: ['default'],
    ...overrides,
  }
}

describe('model-changelog', () => {
  it('detects recently launched models by Unix seconds or milliseconds created_time', () => {
    const nowMs = Date.parse('2026-12-26T12:00:00Z')
    const threeDaysAgoSec = Math.floor((nowMs - 3 * 86400 * 1000) / 1000)
    const monthAgoSec = Math.floor((nowMs - 40 * 86400 * 1000) / 1000)

    expect(
      isRecentModel(makeModel({ created_time: threeDaysAgoSec }), nowMs)
    ).toBe(true)
    expect(isRecentModel(makeModel({ created_time: monthAgoSec }), nowMs)).toBe(
      false
    )
    expect(isRecentModel(makeModel({ created_time: undefined }), nowMs)).toBe(
      false
    )
  })

  it('detects added, price_drop, price_up, group_update, and deprecated models between snapshots', () => {
    const prevModels = [
      makeModel({
        model_name: 'claude-sonnet-4.5',
        model_ratio: 1.5,
        completion_ratio: 5,
        enable_groups: ['default'],
      }),
      makeModel({
        model_name: 'gpt-4o-mini',
        model_ratio: 0.1,
        completion_ratio: 4,
        enable_groups: ['default'],
      }),
      makeModel({
        model_name: 'legacy-v1',
        model_ratio: 1.0,
        completion_ratio: 2,
        enable_groups: ['default'],
      }),
      makeModel({
        model_name: 'gemini-3-pro',
        model_ratio: 1.0,
        completion_ratio: 6,
        enable_groups: ['default'],
      }),
    ]

    const prevSnap = buildModelSnapshot(prevModels)

    const nextModels = [
      // Price drop (-40%)
      makeModel({
        model_name: 'claude-sonnet-4.5',
        model_ratio: 0.9,
        completion_ratio: 5,
        enable_groups: ['default'],
      }),
      // Price increase (+50%)
      makeModel({
        model_name: 'gpt-4o-mini',
        model_ratio: 0.15,
        completion_ratio: 4,
        enable_groups: ['default'],
      }),
      // New group opened
      makeModel({
        model_name: 'gemini-3-pro',
        model_ratio: 1.0,
        completion_ratio: 6,
        enable_groups: ['default', 'gemini_special'],
      }),
      // Brand new model
      makeModel({
        model_name: 'deepseek-r2',
        model_ratio: 0.2,
        completion_ratio: 3,
        enable_groups: ['deepseek_offpeak'],
      }),
    ]

    const diffs = diffModelSnapshots(prevSnap, nextModels)
    const byModel = new Map(diffs.map((d) => [d.modelName, d]))

    expect(byModel.get('claude-sonnet-4.5')?.changeType).toBe('price_drop')
    expect(byModel.get('claude-sonnet-4.5')?.deltaPct).toBe(-40)
    expect(byModel.get('gpt-4o-mini')?.changeType).toBe('price_up')
    expect(byModel.get('gpt-4o-mini')?.deltaPct).toBe(50)
    expect(byModel.get('gemini-3-pro')?.changeType).toBe('group_update')
    expect(byModel.get('gemini-3-pro')?.addedGroups).toEqual(['gemini_special'])
    expect(byModel.get('deepseek-r2')?.changeType).toBe('new')
    expect(byModel.get('legacy-v1')?.changeType).toBe('deprecated')
    expect(byModel.get('legacy-v1')?.available).toBe(false)
  })

  it('merges official changelogs, snapshot diffs, and recent created_time without duplicates', () => {
    const nowMs = Date.parse('2026-12-26T12:00:00Z')
    const recentSec = Math.floor((nowMs - 2 * 86400 * 1000) / 1000)
    const models = [
      makeModel({ model_name: 'claude-sonnet-4.5', created_time: recentSec }),
      makeModel({ model_name: 'gpt-5.2', created_time: recentSec }),
    ]

    const { entries, fingerprint } = mergeModelChangelog({
      officialEntries: [
        {
          id: 'off-1',
          model_name: 'claude-sonnet-4.5',
          change_type: 'new',
          summary: 'Official launch highlight',
        },
      ],
      snapshotDiffs: [],
      currentModels: models,
      nowMs,
    })

    expect(entries).toHaveLength(2)
    expect(entries[0]?.modelName).toBe('claude-sonnet-4.5')
    expect(entries[0]?.source).toBe('official')
    expect(entries[0]?.summary).toBe('Official launch highlight')
    expect(entries[1]?.modelName).toBe('gpt-5.2')
    expect(entries[1]?.source).toBe('created_time')
    expect(fingerprint.length).toBeGreaterThan(0)
  })

  it('detects group ratio drops and increases separately from model price drops and categorizes sections', () => {
    const prevRatios = buildGroupRatioSnapshot({
      claude_special: 0.7,
      gpt_pool: 0.6,
      gemini: 0.8,
    })
    const nextRatios = {
      claude_special: 0.55,
      gpt_pool: 0.6,
      gemini: 0.96,
    }
    const usableGroup = {
      claude_special: { desc: 'Claude 特价', ratio: 0.55 },
      gemini: { desc: 'Gemini', ratio: 0.96 },
    }

    const ratioDiffs = diffGroupRatioSnapshots(
      prevRatios,
      nextRatios,
      usableGroup
    )
    expect(ratioDiffs).toHaveLength(2)

    const byKey = new Map(ratioDiffs.map((d) => [d.groupKey, d]))
    expect(byKey.get('claude_special')?.changeType).toBe('group_ratio_drop')
    expect(byKey.get('claude_special')?.modelName).toBe('Claude 特价')
    expect(byKey.get('claude_special')?.oldPriceText).toBe('×0.7')
    expect(byKey.get('claude_special')?.newPriceText).toBe('×0.55')
    expect(byKey.get('claude_special')?.deltaPct).toBe(-21)

    expect(byKey.get('gemini')?.changeType).toBe('group_ratio_up')
    expect(byKey.get('gemini')?.deltaPct).toBe(20)

    const { entries } = mergeModelChangelog({
      officialEntries: [
        {
          id: 'off-model-drop',
          model_name: 'deepseek-v3.2',
          change_type: 'price_drop',
          old_price: '$0.43 / 1M',
          new_price: '$0.28 / 1M',
          delta_pct: -35,
        },
        {
          id: 'off-launch',
          model_name: 'claude-sonnet-4.5',
          change_type: 'new',
        },
      ],
      snapshotDiffs: [],
      groupRatioDiffs: ratioDiffs,
      currentModels: [makeModel({ model_name: 'claude-sonnet-4.5' })],
      usableGroup,
    })

    const sections = groupModelChangelogEntries(entries)
    expect(sections.map((s) => s.key)).toEqual([
      'new',
      'price_drop',
      'group_ratio_drop',
      'price_adjust',
    ])
  })

  it('uses parsed tiered_expr token prices instead of 37.5 ($75/M) sentinel in changelog entries', () => {
    const nowMs = Date.parse('2026-12-27T12:00:00Z')
    const recentSec = Math.floor((nowMs - 86400 * 1000) / 1000)
    const { entries } = mergeModelChangelog({
      officialEntries: [],
      snapshotDiffs: [],
      currentModels: [
        makeModel({
          model_name: 'claude-opus-5',
          model_ratio: 37.5,
          completion_ratio: 1,
          billing_mode: 'tiered_expr',
          billing_expr: 'tier("standard", p * 5 + cr * 0.5 + c * 25)',
          created_time: recentSec,
        }),
        makeModel({
          model_name: 'doubao-seedance-2-video-4k',
          model_ratio: 37.5,
          completion_ratio: 1,
          billing_mode: 'tiered_expr',
          billing_expr: 'tier("base", u("seconds") * 5.6)',
          created_time: recentSec,
        }),
      ],
      nowMs,
    })

    const byName = new Map(entries.map((e) => [e.modelName, e]))
    expect(byName.get('claude-opus-5')?.newPriceText).toBe('$5 / $25')
    expect(byName.get('doubao-seedance-2-video-4k')?.newPriceText).toBe('')
  })

  it('applies the lowest enabled group multiplier to newly launched model prices while preserving base price', () => {
    const nowMs = Date.parse('2026-12-29T12:00:00Z')
    const recentSec = Math.floor((nowMs - 3600 * 1000) / 1000)
    const { entries } = mergeModelChangelog({
      officialEntries: [],
      snapshotDiffs: [],
      currentModels: [
        makeModel({
          model_name: 'qwen3.8-max',
          model_ratio: 37.5,
          completion_ratio: 1,
          billing_mode: 'tiered_expr',
          billing_expr: 'tier("standard", p * 12 + c * 36)',
          enable_groups: ['国模集合-2号池'],
          created_time: recentSec,
        }),
        makeModel({
          model_name: 'gpt-multi-pool',
          model_ratio: 5,
          completion_ratio: 2,
          enable_groups: ['expensive_pool', 'cheap_pool'],
          created_time: recentSec,
        }),
      ],
      groupRatio: {
        '国模集合-2号池': 0.15,
        expensive_pool: 0.6,
        cheap_pool: 0.1,
      },
      usableGroup: {
        '国模集合-2号池': { desc: '', ratio: 0.15 },
        expensive_pool: { desc: 'Expensive', ratio: 0.6 },
        cheap_pool: { desc: 'Cheap Pool', ratio: 0.1 },
      },
      nowMs,
    })

    const byName = new Map(entries.map((e) => [e.modelName, e]))
    expect(byName.get('qwen3.8-max')).toMatchObject({
      newPriceText: '$1.8 / $5.4',
      basePriceText: '$12 / $36',
      groupKey: '国模集合-2号池',
      groupLabel: '国模集合-2号池',
      appliedGroupRatio: 0.15,
      enabledGroupCount: 1,
    })
    expect(byName.get('gpt-multi-pool')).toMatchObject({
      newPriceText: '$1 / $2',
      basePriceText: '$10 / $20',
      groupKey: 'cheap_pool',
      groupLabel: 'Cheap Pool',
      appliedGroupRatio: 0.1,
      enabledGroupCount: 2,
    })
  })

  it('aggregates group_update model diffs into group cards with ratios and group-adjusted model lists', () => {
    const prevModels = [
      makeModel({
        model_name: 'gpt-6-astra',
        model_ratio: 5,
        completion_ratio: 5,
        enable_groups: ['default'],
      }),
      makeModel({
        model_name: 'gpt-6-sol',
        model_ratio: 1,
        completion_ratio: 5,
        enable_groups: ['default'],
      }),
    ]
    const prevSnap = buildModelSnapshot(prevModels)

    const nextModels = [
      makeModel({
        model_name: 'gpt-6-astra',
        model_ratio: 5,
        completion_ratio: 5,
        enable_groups: ['default', 'GPT-6A系列（免费fast）', 'GPT蒸馏专用'],
      }),
      makeModel({
        model_name: 'gpt-6-sol',
        model_ratio: 1,
        completion_ratio: 5,
        enable_groups: ['default', 'GPT蒸馏专用'],
      }),
    ]

    const groupRatio = {
      default: 1,
      'GPT-6A系列（免费fast）': 0.08,
      GPT蒸馏专用: 0.1,
    }
    const usableGroup = {
      default: { desc: '', ratio: 1 },
      'GPT-6A系列（免费fast）': { desc: '', ratio: 0.08 },
      GPT蒸馏专用: { desc: '', ratio: 0.1 },
    }

    const diffs = diffModelSnapshots(
      prevSnap,
      nextModels,
      Date.now(),
      groupRatio,
      usableGroup
    )
    const { entries } = mergeModelChangelog({
      officialEntries: [],
      snapshotDiffs: diffs,
      currentModels: nextModels,
      groupRatio,
      usableGroup,
    })

    // 2 models gaining 2 new groups should collapse into 2 group cards sorted by ratio
    expect(entries).toHaveLength(2)
    expect(entries[0]).toMatchObject({
      targetKind: 'group',
      changeType: 'group_update',
      groupKey: 'GPT-6A系列（免费fast）',
      modelName: 'GPT-6A系列（免费fast）',
      appliedGroupRatio: 0.08,
      newPriceText: '×0.08',
    })
    expect(entries[0]?.groupModels).toEqual([
      expect.objectContaining({
        modelName: 'gpt-6-astra',
        priceText: '$0.8 / $4',
        basePriceText: '$10 / $50',
        newlyAdded: true,
      }),
    ])

    expect(entries[1]).toMatchObject({
      targetKind: 'group',
      changeType: 'group_update',
      groupKey: 'GPT蒸馏专用',
      appliedGroupRatio: 0.1,
      newPriceText: '×0.1',
    })
    expect(entries[1]?.groupModels?.map((m) => m.modelName)).toEqual([
      'gpt-6-astra',
      'gpt-6-sol',
    ])
  })
})
