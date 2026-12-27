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
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { STATUS_QUERY_KEY } from '@/lib/status-query'
import { useAuthStore } from '@/stores/auth-store'

import { SpecialGroupTierCard } from '../components/special-group-tier-card'

function renderCard(
  variant: 'showcase' | 'compact',
  status: Record<string, unknown>
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  client.setQueryData(STATUS_QUERY_KEY, status)
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => <SpecialGroupTierCard variant={variant} />,
    }),
    history: createMemoryHistory({ initialEntries: ['/wallet'] }),
  })
  return render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}

describe('SpecialGroupTierCard', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('does not fetch or render when benefit_enabled is false', async () => {
    const getSpy = vi.spyOn(api, 'get')
    renderCard('showcase', { benefit_enabled: false })
    await new Promise((r) => setTimeout(r, 40))
    expect(getSpy).not.toHaveBeenCalledWith('/api/user/benefit')
    expect(screen.queryByText('Unlock Exclusive Group Pricing')).toBeNull()
  })

  it('renders both top-up and consumption progress and claims special group when eligible', async () => {
    const user = userEvent.setup()
    useAuthStore.setState((state) => ({
      ...state,
      auth: {
        ...state.auth,
        user: {
          id: 42,
          username: 'alex_dev',
          role: 1,
          status: 1,
          group: 'default',
        } as never,
      },
    }))

    let claimed = false
    vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
      if (url === '/api/user/benefit') {
        return {
          data: {
            success: true,
            data: {
              consume_log_enabled: true,
              checkin: {
                enabled: false,
                min_reward_amount: 0,
                max_reward_amount: 0,
                streak_days: 0,
                streak_bonus_enabled: false,
                streak_bonus_days: 0,
                streak_bonus_amount: 0,
                streak_bonus_active: false,
                total_topup_cny: 120,
                min_topup_cny: 0,
                today_consumed_cny: 0,
                min_daily_consume_cny: 0,
                topup_ok: true,
                consume_ok: true,
                checked_in_today: false,
                eligible: false,
              },
              group_claim: {
                enabled: true,
                claimed,
                target_group: 'vip',
                target_ratio: 1,
                target_group_rates: [
                  {
                    group: 'claude_official',
                    desc: 'Claude 官 key',
                    base_ratio: 1,
                    special_ratio: 0.75,
                  },
                  {
                    group: 'claude_vip',
                    desc: 'Claude VIP 专线',
                    base_ratio: 0.45,
                    special_ratio: 0.45,
                    exclusive: true,
                  },
                ],
                total_topup_cny: 120,
                min_topup_cny: 100,
                topup_ok: true,
                total_consumed_cny: 68,
                min_consume_cny: 50,
                consume_ok: true,
                eligible: !claimed,
                blocked_by_subscription: false,
              },
            },
          },
        }
      }
      if (url === '/api/user/self') {
        return {
          data: {
            success: true,
            data: {
              id: 42,
              username: 'alex_dev',
              role: 1,
              status: 1,
              group: 'vip_claude',
            },
          },
        }
      }
      return { data: { success: true, data: {} } }
    })

    const postSpy = vi
      .spyOn(api, 'post')
      .mockImplementation(async (url: string) => {
        if (url === '/api/user/benefit/group') {
          claimed = true
          return {
            data: {
              success: true,
              data: {
                target_group: 'vip_claude',
                target_ratio: 0.55,
                claimed_at: 1700000000,
              },
            },
          }
        }
        return { data: { success: true } }
      })

    renderCard('showcase', { benefit_enabled: true })

    expect(
      await screen.findByText('Unlock Exclusive Group Pricing')
    ).toBeVisible()
    expect(screen.getByText('vip')).toBeVisible()
    expect(screen.getByText('Claude 官 key')).toBeVisible()
    expect(screen.getByText('Claude VIP 专线')).toBeVisible()
    expect(screen.getByText('¥120.00 / ¥100.00')).toBeVisible()
    expect(screen.getByText('¥68.00 / ¥50.00')).toBeVisible()

    await user.click(
      screen.getByRole('button', { name: /Claim Special Group/i })
    )

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith('/api/user/benefit/group')
    })
    expect(await screen.findByText('Unlocked')).toBeVisible()
  })
})
