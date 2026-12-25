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
import { describe, expect, test } from 'vitest'

import type { PricingModel } from '@/features/pricing/types'

import { formatRatio, summarizeProviders } from '../provider-data'
import { MAGNET_PROVIDERS } from '../providers'

function model(name: string, extra: Partial<PricingModel> = {}): PricingModel {
  return {
    id: 0,
    model_name: name,
    quota_type: 0,
    model_ratio: 1.5,
    completion_ratio: 5,
    enable_groups: ['default'],
    ...extra,
  }
}

describe('fridge provider summaries from /api/pricing', () => {
  const data = {
    vendors: [
      { id: 1, name: 'Anthropic', icon: 'Claude.Color' },
      { id: 2, name: '字节跳动', icon: 'Doubao.Color' },
    ],
    groupRatio: { default: 1, vip: 0.55 },
    usableGroup: { default: { desc: 'Default', ratio: 1 }, vip: { desc: 'VIP', ratio: 0.55 } },
    models: [
      model('claude-haiku-4-5', { vendor_id: 1 }),
      model('claude-sonnet-4-5', { vendor_id: 1, enable_groups: ['default', 'vip'] }),
      model('doubao-seed-1.6', { vendor_id: 2 }),
      model('gpt-5.1'),
      model('gpt-image-1', { quota_type: 1, model_price: 0.04, model_ratio: 0 }),
      model('dynamic-only', { vendor_id: 1, model_ratio: 0 }),
    ],
  }
  const out = summarizeProviders(MAGNET_PROVIDERS, data)

  test('models are grouped by vendor id, or by model name when the vendor is missing', () => {
    expect(out.anthropic.modelCount).toBe(3)
    expect(out.bytedance.vendorName).toBe('字节跳动')
    expect(out.openai.modelCount).toBe(2)
    expect(out.mistral.modelCount).toBe(0)
  })

  test('preferred flagship models come first and unpriced models are left out', () => {
    expect(out.anthropic.priced.map((m) => m.model_name)).toEqual([
      'claude-sonnet-4-5',
      'claude-haiku-4-5',
    ])
    expect(out.openai.priced.map((m) => m.model_name)).toContain('gpt-image-1')
  })

  test('groups come from the models enable_groups with their configured ratio', () => {
    expect(out.anthropic.groups).toEqual([
      { name: 'default', label: 'Default', ratio: 1 },
      { name: 'vip', label: 'VIP', ratio: 0.55 },
    ])
  })

  test('ratios print like the approved design', () => {
    expect(formatRatio(1)).toBe('×1.0')
    expect(formatRatio(0.55)).toBe('×0.55')
  })
})
