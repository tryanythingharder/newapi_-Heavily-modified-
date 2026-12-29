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

import {
  formatGroupDisplayLabel,
  formatRatio,
  formatRechargeEquivalenceRate,
  hasUsablePrice,
  officialPerMillion,
  sampleCallUsd,
  summarizeProviders,
} from '../provider-data'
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
    usableGroup: {
      default: { desc: 'Default', ratio: 1 },
      vip: { desc: 'VIP', ratio: 0.55 },
    },
    models: [
      model('claude-haiku-4-5', { vendor_id: 1 }),
      model('claude-sonnet-4-5', {
        vendor_id: 1,
        enable_groups: ['default', 'vip'],
      }),
      model('doubao-seed-1.6', { vendor_id: 2 }),
      model('gpt-5.1'),
      model('gpt-image-1', {
        quota_type: 1,
        model_price: 0.04,
        model_ratio: 0,
      }),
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

  test('groups come from the models enable_groups sorted cheapest ratio first', () => {
    expect(out.anthropic.groups).toEqual([
      { name: 'vip', label: 'VIP', desc: 'VIP', ratio: 0.55 },
      { name: 'default', label: 'Default', desc: 'Default', ratio: 1 },
    ])
  })

  test('inferred vendor metadata matches models without vendor_id and keeps readable group names', () => {
    const inferred = summarizeProviders(MAGNET_PROVIDERS, {
      vendors: [{ id: 1, name: 'Google', icon: 'Gemini.Color' }],
      groupRatio: {
        '不降智GPT-2': 0.2,
        自部署: 0.25,
        站长自建生图: 1,
      },
      usableGroup: {
        '不降智GPT-2': { desc: '不降智', ratio: 0.2 },
        自部署: {
          desc: '参考输出速度 300+ tok/s，适合实时对话和交互式编程。',
          ratio: 0.25,
        },
        站长自建生图: { desc: '', ratio: 1 },
      },
      models: [
        model('nano-banana-pro', {
          vendor: { name: 'Google', icon: 'Gemini.Color' },
          enable_groups: ['站长自建生图'],
        }),
        model('deepseek-r1', {
          enable_groups: ['自部署'],
        }),
        model('gpt-5', {
          enable_groups: ['不降智GPT-2'],
        }),
      ],
    })

    expect(inferred.google.groups.map((g) => g.name)).toEqual(['站长自建生图'])
    expect(inferred.deepseek.groups[0].label).toBe('自部署')
    expect(inferred.openai.groups[0].label).toBe('不降智GPT-2')
    expect(formatGroupDisplayLabel('default', 'Default')).toBe('Default')
    expect(
      formatGroupDisplayLabel(
        '自部署',
        '参考输出速度 300+ tok/s，适合实时对话和交互式编程。'
      )
    ).toBe('自部署')
  })

  test('ratios print like the approved design', () => {
    expect(formatRatio(1)).toBe('×1.0')
    expect(formatRatio(0.55)).toBe('×0.55')
  })

  test('resolves real tiered_expr token prices instead of legacy 37.5 ($75/M) sentinel', () => {
    const claudeOpus5 = model('claude-opus-5', {
      vendor_id: 1,
      model_ratio: 37.5,
      completion_ratio: 1,
      billing_mode: 'tiered_expr',
      billing_expr:
        'tier("standard", p * 5 + cr * 0.5 + cc * 6.25 + cc1h * 6.25 + c * 25)',
    })
    const gpt61 = model('gpt-6.1-sol', {
      model_ratio: 37.5,
      completion_ratio: 2,
      billing_mode: 'tiered_expr',
      billing_expr:
        'len <= 272000 ? tier("0_272k", p * 2 + cr * 0.2 + cc * 2.5 + c * 10) : tier("272k_plus", p * 4 + cr * 0.2 + cc * 5 + c * 15)',
    })
    const videoTask = model('doubao-seedance-2-video-4k', {
      vendor_id: 2,
      model_ratio: 37.5,
      completion_ratio: 1,
      billing_mode: 'tiered_expr',
      billing_expr: 'tier("base", u("seconds") * 5.6)',
    })

    expect(hasUsablePrice(claudeOpus5)).toBe(true)
    expect(officialPerMillion(claudeOpus5)).toEqual({ input: 5, output: 25 })
    expect(sampleCallUsd(claudeOpus5)).toBeCloseTo(0.035, 6)

    expect(hasUsablePrice(gpt61)).toBe(true)
    expect(officialPerMillion(gpt61)).toEqual({ input: 2, output: 10 })

    // Task-usage expressions must NOT fall back to 37.5 * 2 = $75/M token pricing
    expect(hasUsablePrice(videoTask)).toBe(false)
  })

  test('formats ¥1 = $1 instead of $1 = $1 when display currency is USD with price=1', () => {
    expect(
      formatRechargeEquivalenceRate({ priceRate: 1, usdExchangeRate: 1 })
    ).toBe('¥1')
    expect(
      formatRechargeEquivalenceRate({ priceRate: 0.5, usdExchangeRate: 1 })
    ).toBe('$0.5')
  })
})
