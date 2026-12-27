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
  buildModelSnapshot,
  diffModelSnapshots,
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
})
