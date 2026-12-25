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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import {
  DEFAULT_CURRENCY_CONFIG,
  useSystemConfigStore,
} from '@/stores/system-config-store'

import { ModelCard } from '../components/model-card'
import { SearchBar } from '../components/search-bar'
import { ComparePanel, CompareTray } from '../plaza/compare-panel'
import type { PricingModel } from '../types'

function makeModel(overrides: Partial<PricingModel> = {}): PricingModel {
  return {
    id: 1,
    model_name: 'claude-sonnet-4.5',
    vendor_name: 'Anthropic',
    quota_type: 0,
    model_ratio: 1.5,
    completion_ratio: 5,
    cache_ratio: 0.1,
    context_length: 200_000,
    max_output_tokens: 64_000,
    enable_groups: ['default', 'discount'],
    group_ratio: { default: 1, discount: 0.55 },
    supported_endpoint_types: ['openai', 'anthropic'],
    ...overrides,
  }
}

let queryClient: QueryClient

beforeEach(() => {
  useSystemConfigStore.getState().setConfig({
    currency: { ...DEFAULT_CURRENCY_CONFIG, quotaDisplayType: 'USD' },
  })
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: { models: [] } },
  })
})

afterEach(() => {
  queryClient.clear()
  vi.restoreAllMocks()
})

describe('v7 model plaza compare & search interactions', () => {
  it('toggles pin-for-compare on a card without opening details', async () => {
    const user = userEvent.setup()
    const onClick = vi.fn()
    const onTogglePin = vi.fn()

    const { rerender } = render(
      <ModelCard
        model={makeModel()}
        onClick={onClick}
        pinned={false}
        onTogglePin={onTogglePin}
      />
    )

    const pinBtn = screen.getByRole('button', { name: 'Pin to compare' })
    expect(pinBtn).toHaveAttribute('aria-pressed', 'false')
    await user.click(pinBtn)
    expect(onTogglePin).toHaveBeenCalledWith('claude-sonnet-4.5')
    expect(onClick).not.toHaveBeenCalled()

    rerender(
      <ModelCard
        model={makeModel()}
        onClick={onClick}
        pinned
        onTogglePin={onTogglePin}
      />
    )
    expect(
      screen.getByRole('button', { name: 'Remove from compare' })
    ).toHaveAttribute('aria-pressed', 'true')
  })

  it('enables Compare only when at least 2 models are pinned and opens side-by-side highlights', async () => {
    const user = userEvent.setup()
    const onOpenCompare = vi.fn()
    const onRemove = vi.fn()
    const onClear = vi.fn()

    const m1 = makeModel({
      id: 1,
      model_name: 'claude-sonnet-4.5',
      model_ratio: 1.5,
      completion_ratio: 5,
    })
    const m2 = makeModel({
      id: 2,
      model_name: 'gpt-5.1',
      vendor_name: 'OpenAI',
      model_ratio: 0.625,
      completion_ratio: 8,
      context_length: 400_000,
    })

    const { rerender } = render(
      <CompareTray
        pinnedModels={[m1]}
        onRemove={onRemove}
        onClear={onClear}
        onOpenCompare={onOpenCompare}
      />
    )

    expect(screen.getByRole('button', { name: 'Compare' })).toBeDisabled()

    rerender(
      <CompareTray
        pinnedModels={[m1, m2]}
        onRemove={onRemove}
        onClear={onClear}
        onOpenCompare={onOpenCompare}
      />
    )

    const compareBtn = screen.getByRole('button', { name: 'Compare' })
    expect(compareBtn).toBeEnabled()
    await user.click(compareBtn)
    expect(onOpenCompare).toHaveBeenCalledOnce()

    await user.click(
      screen.getByRole('button', { name: 'Remove claude-sonnet-4.5' })
    )
    expect(onRemove).toHaveBeenCalledWith('claude-sonnet-4.5')

    await user.click(screen.getByRole('button', { name: 'Clear' }))
    expect(onClear).toHaveBeenCalledOnce()

    render(
      <QueryClientProvider client={queryClient}>
        <ComparePanel
          open
          onOpenChange={vi.fn()}
          models={[m1, m2]}
          selectedGroup='all'
          usableGroup={{
            default: { desc: 'Standard', ratio: 1 },
            discount: { desc: 'Discount', ratio: 0.55 },
          }}
          tokenUnit='M'
          showRechargePrice={false}
          priceRate={1}
          usdExchangeRate={1}
        />
      </QueryClientProvider>
    )

    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('claude-sonnet-4.5')).toBeVisible()
    expect(within(dialog).getByText('gpt-5.1')).toBeVisible()
    // gpt-5.1 has lower input price and larger 400K context window
    const bestCells = dialog.querySelectorAll('.pz-cmp-cell.is-best')
    expect(bestCells.length).toBeGreaterThanOrEqual(2)
  })

  it('focuses the search bar with the slash shortcut and clears on Escape', async () => {
    const user = userEvent.setup()
    const onClear = vi.fn()
    render(<SearchBar value='claude' onChange={vi.fn()} onClear={onClear} />)

    const input = screen.getByRole('textbox', { name: 'Search models' })
    expect(input).not.toHaveFocus()
    await user.keyboard('/')
    expect(input).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(onClear).toHaveBeenCalledOnce()
  })
})
