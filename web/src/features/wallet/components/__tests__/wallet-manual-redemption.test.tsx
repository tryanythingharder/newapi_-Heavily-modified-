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
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode } from 'react'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { api } from '@/lib/api'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { Wallet } from '../../index'
import type { TopupInfo } from '../../types'

const code = '0123456789abcdef0123456789abcdef'
const config: TopupInfo = {
  enable_online_topup: false,
  enable_stripe_topup: false,
  enable_liandong_shop: true,
  liandong_shop_url: 'https://shop.example/store',
  liandong_display_name: 'My card shop',
  enable_redemption: true,
  payment_compliance_confirmed: true,
  pay_methods: [{ name: 'Retired Liandong payment', type: 'liandong' }],
  min_topup: 1,
  stripe_min_topup: 1,
  amount_options: [2, 10],
  discount: {},
}

let queryClient: QueryClient
let savedConfig: ReturnType<typeof useSystemConfigStore.getState>['config']
let selfReads: number

beforeEach(() => {
  savedConfig = useSystemConfigStore.getState().config
  localStorage.clear()
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  selfReads = 0
  vi.spyOn(toast, 'success').mockImplementation(() => 'success')
  vi.spyOn(toast, 'error').mockImplementation(() => 'error')
  vi.spyOn(api, 'get').mockImplementation(async (url) => {
    if (url === '/api/status') {
      return {
        data: {
          success: true,
          data: {
            price: 7.3,
            quota_per_unit: 500000,
            quota_display_type: 'USD',
          },
        },
      }
    }
    if (url === '/api/user/topup/info') {
      return { data: { success: true, data: config } }
    }
    if (url === '/api/user/self') {
      selfReads += 1
      return {
        data: {
          success: true,
          data: {
            id: 7,
            username: 'shop-user',
            quota: selfReads > 1 ? 1500000 : 500000,
            used_quota: 0,
            request_count: 0,
            aff_quota: 0,
            aff_history_quota: 0,
            aff_count: 0,
            group: 'default',
          },
        },
      }
    }
    if (url === '/api/user/aff') {
      return { data: { success: true, data: 'test-affiliate' } }
    }
    if (url === '/api/subscription/plans') {
      return { data: { success: true, data: [] } }
    }
    if (url === '/api/subscription/self') {
      return {
        data: {
          success: true,
          data: { subscriptions: [], all_subscriptions: [] },
        },
      }
    }
    if (url?.startsWith('/api/user/topup/self?')) {
      return { data: { success: true, data: { items: [], total: 0 } } }
    }
    throw new Error(`Unexpected GET ${url}`)
  })
})

afterEach(() => {
  cleanup()
  queryClient.clear()
  vi.restoreAllMocks()
  useSystemConfigStore.setState({ config: savedConfig })
  localStorage.clear()
  window.history.replaceState(null, '', '/')
})

function renderWallet() {
  return render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <Wallet clearPaymentReturn={async () => undefined} />
      </QueryClientProvider>
    </StrictMode>
  )
}

describe('wallet manual-only shop flow', () => {
  test('never creates a quote, order or redemption from a return parameter, iframe event or shop message', async () => {
    const post = vi
      .spyOn(api, 'post')
      .mockResolvedValue({ data: { success: true, data: 1000000 } })
    window.history.replaceState(
      null,
      '',
      `/wallet?ldxp_code=${code}&amount=99999&paid=true`
    )
    renderWallet()
    const user = userEvent.setup()
    await user.click(
      await screen.findByRole('button', { name: 'Buy redemption codes' })
    )
    const frame = screen.getByTitle('Card shop: My card shop')
    expect(await screen.findByLabelText('Have a Code?')).toHaveValue('')
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Retired Liandong payment' })
    ).not.toBeInTheDocument()
    fireEvent.load(frame)
    await act(async () => {
      window.dispatchEvent(
        new MessageEvent('message', {
          origin: 'https://shop.example',
          data: { ldxp_code: code, key: code, amount: 99999, status: 'paid' },
        })
      )
    })
    expect(post).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Have a Code?')).toHaveValue('')
  })

  test('submits a purchased code only after explicit user action and refreshes wallet data', async () => {
    const post = vi
      .spyOn(api, 'post')
      .mockResolvedValue({ data: { success: true, data: 1000000 } })
    const user = userEvent.setup()
    renderWallet()
    const input = await screen.findByLabelText('Have a Code?')
    await screen.findByRole('button', { name: 'Buy redemption codes' })
    const readsBefore = selfReads
    await user.type(input, ` ${code} `)
    expect(post).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Redeem' }))
    await waitFor(() => expect(input).toHaveValue(''))
    expect(post).toHaveBeenCalledExactlyOnceWith('/api/user/topup', {
      key: code,
    })
    expect(selfReads).toBeGreaterThan(readsBefore)
    expect(toast.success).toHaveBeenCalledWith(
      expect.stringContaining('Redemption successful!')
    )
  })

  test('keeps the entered code on failure without an automatic retry', async () => {
    const post = vi.spyOn(api, 'post').mockResolvedValue({
      data: { success: false, message: 'Redemption failed' },
    })
    const user = userEvent.setup()
    renderWallet()
    const input = await screen.findByLabelText('Have a Code?')
    await user.type(input, code)
    await user.click(screen.getByRole('button', { name: 'Redeem' }))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Redeem' })).toBeEnabled()
    )
    expect(input).toHaveValue(code)
    expect(post).toHaveBeenCalledExactlyOnceWith('/api/user/topup', {
      key: code,
    })
    expect(toast.success).not.toHaveBeenCalled()
  })
})
