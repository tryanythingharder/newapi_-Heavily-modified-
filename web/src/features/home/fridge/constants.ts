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

/**
 * 示意数据 (illustrative values)
 *
 * Everything in this file is placeholder content from the approved prototype.
 * No API exposes it yet; every other number on the home page comes from
 * /api/status or /api/pricing. Replace these when a real source exists.
 */

/** 示意：首字延迟 P50（秒）与 24h 成功率（%）。没有接口提供这些指标。 */
export const ILLUSTRATIVE_ROUTE_HEALTH: Record<
  string,
  { p50: number; success: number }
> = {
  anthropic: { p50: 1.9, success: 99.6 },
  openai: { p50: 1.2, success: 99.8 },
  google: { p50: 1.6, success: 99.4 },
  deepseek: { p50: 0.9, success: 99.9 },
  bytedance: { p50: 1.1, success: 99.7 },
  moonshot: { p50: 1.1, success: 99.7 },
  qwen: { p50: 1.1, success: 99.7 },
  zhipu: { p50: 1.1, success: 99.7 },
  minimax: { p50: 1.3, success: 99.5 },
  xai: { p50: 1.4, success: 99.5 },
  mistral: { p50: 1.2, success: 99.6 },
  meta: { p50: 1.3, success: 99.5 },
}

/** 示意：模型没有 context_length 时用的上下文长度。 */
export const ILLUSTRATIVE_CONTEXT: Record<string, string> = {
  anthropic: '200K',
  openai: '400K',
  google: '1M',
  deepseek: '128K',
  bytedance: '256K',
  moonshot: '256K',
  qwen: '256K',
  zhipu: '200K',
  minimax: '200K',
  xai: '256K',
  mistral: '128K',
  meta: '1M',
}

/** 示意：429 自动换线演示（金额为美元，按站点货币显示）。 */
export const ILLUSTRATIVE_REROUTE = {
  path: 'POST /v1/messages',
  model: 'claude-sonnet-4.5',
  ratioA: 0.55,
  ratioB: 1,
  switchSeconds: 0.31,
  costUSD: 0.0123,
}

/** 示意：充值规则卡片。站点没有公开这些规则的接口。 */
export const ILLUSTRATIVE_COUPONS = [
  {
    big: '¥2',
    unit: '',
    titleKey: 'Free on sign-up',
    descKey: 'Enough for hundreds of test calls',
    color: '#FF4F1F',
    rotate: -2.5,
  },
  {
    big: '10',
    unit: 'CNY',
    titleKey: 'Minimum top-up',
    descKey: 'Alipay / WeChat Pay, usable right away',
    color: '#2F6BD9',
    rotate: 1.8,
  },
  {
    big: '5',
    unit: '%',
    titleKey: 'First top-up bonus',
    descKey: 'Extra credit added to your first top-up',
    color: '#2A9D8F',
    rotate: -1.2,
  },
  {
    big: '2',
    unit: '%',
    titleKey: 'Lifetime referral share',
    descKey: 'You get 2% of every top-up your friends make',
    color: '#8C5BD6',
    rotate: 2.4,
  },
] as const
