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
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { STATUS_QUERY_KEY } from '@/lib/status-query'
import { useAuthStore } from '@/stores/auth-store'

import { SpecialGroupUpgradeModal } from '../special-group-upgrade-modal'

function renderModal(
  initialPath: string,
  status: Record<string, unknown> = { benefit_enabled: true }
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  client.setQueryData(STATUS_QUERY_KEY, status)
  const router = createRouter({
    routeTree: createRootRoute({ component: SpecialGroupUpgradeModal }),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  })
  return render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}

describe('SpecialGroupUpgradeModal', () => {
  beforeEach(() => {
    useAuthStore.setState((state) => ({
      ...state,
      auth: {
        ...state.auth,
        user: {
          id: 7,
          username: 'bingining',
          role: 1,
          status: 1,
          group: 'default',
        } as never,
      },
    }))
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('auto-opens when user was auto-upgraded and stays dismissed after acknowledging', async () => {
    const user = userEvent.setup()
    let unnotified = true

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
                total_topup_cny: 102,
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
                auto_grant: true,
                claimed: true,
                claimed_at: 1798600000,
                unnotified,
                target_group: 'SVIP',
                target_ratio: 1,
                target_group_rates: [
                  {
                    group: '不降智GPT-1',
                    base_ratio: 0.13,
                    special_ratio: 0.12,
                  },
                  {
                    group: '满血CCMAX',
                    base_ratio: 0.9,
                    special_ratio: 0.85,
                  },
                ],
                total_topup_cny: 102,
                min_topup_cny: 100,
                topup_ok: true,
                total_consumed_cny: 102,
                min_consume_cny: 100,
                consume_ok: true,
                eligible: false,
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
              id: 7,
              username: 'bingining',
              role: 1,
              status: 1,
              group: 'SVIP',
            },
          },
        }
      }
      return { data: { success: true, data: {} } }
    })

    const postSpy = vi
      .spyOn(api, 'post')
      .mockImplementation(async (url: string) => {
        if (url === '/api/user/benefit/group/ack') {
          unnotified = false
          return { data: { success: true, data: { notified_at: 1798600100 } } }
        }
        return { data: { success: true } }
      })

    const first = renderModal('/')

    expect(
      await screen.findByText('Congratulations! Upgraded to SVIP')
    ).toBeVisible()
    expect(screen.getByText('不降智GPT-1')).toBeVisible()
    expect(screen.getByText('×0.12')).toBeVisible()
    expect(screen.getByText('满血CCMAX')).toBeVisible()
    expect(screen.getByText('×0.85')).toBeVisible()

    // Auth store user group refreshes to SVIP
    await waitFor(() => {
      expect(useAuthStore.getState().auth.user?.group).toBe('SVIP')
    })

    // Acknowledge modal
    await user.click(screen.getByRole('button', { name: /Got it/i }))

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith('/api/user/benefit/group/ack')
      expect(screen.queryByText('Congratulations! Upgraded to SVIP')).toBeNull()
    })
    first.unmount()

    // Mounting on another route stays closed since server recorded notified_at
    const second = renderModal('/pricing')
    await new Promise((r) => setTimeout(r, 80))
    expect(screen.queryByText('Congratulations! Upgraded to SVIP')).toBeNull()
    second.unmount()
  })

  it('does not render when already acknowledged or when signed out', async () => {
    const getSpy = vi.spyOn(api, 'get').mockResolvedValue({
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
            total_topup_cny: 150,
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
            auto_grant: true,
            claimed: true,
            claimed_at: 1798500000,
            unnotified: false,
            target_group: 'SVIP',
            target_ratio: 1,
            total_topup_cny: 150,
            min_topup_cny: 100,
            topup_ok: true,
            total_consumed_cny: 130,
            min_consume_cny: 100,
            consume_ok: true,
            eligible: false,
            blocked_by_subscription: false,
          },
        },
      },
    })

    const first = renderModal('/dashboard')
    await new Promise((r) => setTimeout(r, 60))
    expect(screen.queryByText('GROUP UPGRADE UNLOCKED')).toBeNull()
    first.unmount()

    useAuthStore.setState((state) => ({
      ...state,
      auth: { ...state.auth, user: null },
    }))
    getSpy.mockClear()

    const second = renderModal('/')
    await new Promise((r) => setTimeout(r, 60))
    expect(getSpy).not.toHaveBeenCalledWith('/api/user/benefit')
    second.unmount()
  })
})
