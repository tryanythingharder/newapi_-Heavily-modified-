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
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'

import { api } from '@/lib/api'

import type { TopupInfo } from '../../types'
import { SubscriptionPlansCard } from '../subscription-plans-card'

test('does not offer a stale Liandong method for subscriptions when the card shop is enabled', async ({
  onTestFinished,
}) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  onTestFinished(() => {
    cleanup()
    queryClient.clear()
    vi.restoreAllMocks()
  })
  vi.spyOn(api, 'get').mockImplementation(async (url) => {
    if (url === '/api/subscription/plans') {
      return {
        data: {
          success: true,
          data: [
            {
              plan: {
                id: 1,
                title: 'Monthly plan',
                price_amount: 10,
                currency: 'USD',
                duration_unit: 'month',
                duration_value: 1,
                quota_reset_period: 'never',
                total_amount: 5000000,
                allow_balance_pay: false,
                enabled: true,
              },
            },
          ],
        },
      }
    }
    if (url === '/api/subscription/self') {
      return {
        data: {
          success: true,
          data: { subscriptions: [], all_subscriptions: [] },
        },
      }
    }
    throw new Error(`Unexpected endpoint: ${url}`)
  })
  const topupInfo: TopupInfo = {
    enable_online_topup: true,
    enable_stripe_topup: false,
    enable_liandong_shop: true,
    liandong_shop_url: 'https://shop.example/store',
    payment_compliance_confirmed: true,
    enable_redemption: true,
    pay_methods: [
      { name: 'Liandong Shop', type: 'liandong' },
      { name: 'Alipay', type: 'alipay' },
    ],
    min_topup: 1,
    stripe_min_topup: 1,
    amount_options: [10],
    discount: {},
  }
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={queryClient}>
      <SubscriptionPlansCard topupInfo={topupInfo} />
    </QueryClientProvider>
  )
  await user.click(await screen.findByRole('button', { name: 'Subscribe Now' }))
  const dialog = within(await screen.findByRole('dialog'))
  expect(dialog.getByRole('combobox')).toHaveValue('Alipay')
  await user.click(dialog.getByRole('button', { name: 'Open' }))
  expect(
    await screen.findByRole('option', { name: 'Alipay' })
  ).toBeInTheDocument()
  expect(
    screen.queryByRole('option', { name: 'Liandong Shop' })
  ).not.toBeInTheDocument()
})
