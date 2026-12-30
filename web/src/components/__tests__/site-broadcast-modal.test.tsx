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
import { useModelUpdatesStore } from '@/stores/model-updates-store'
import { useNotificationStore } from '@/stores/notification-store'

import { SiteBroadcastModal } from '../site-broadcast-modal'

function renderBroadcast(
  initialPath: string,
  status: Record<string, unknown> = {}
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  client.setQueryData(STATUS_QUERY_KEY, status)
  const router = createRouter({
    routeTree: createRootRoute({ component: SiteBroadcastModal }),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  })
  return render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}

describe('SiteBroadcastModal', () => {
  beforeEach(() => {
    useNotificationStore.setState({
      lastReadNotice: '',
      readAnnouncementKeys: [],
      closedUntilDate: null,
    })
    useModelUpdatesStore.setState({
      lastSnapshot: null,
      lastGroupRatioSnapshot: null,
      seenFingerprint: '',
      seenEntrySignatures: [],
      dismissedUntilDate: null,
      openModalSignal: 0,
      dismissedModalSignal: 0,
      sessionClosed: false,
      pendingAcknowledge: false,
      requestedTab: null,
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('auto-opens for unread notice & model launches and stays dismissed after confirmation', async () => {
    const user = userEvent.setup()
    vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
      if (url === '/api/notice') {
        return {
          data: {
            success: true,
            data: 'Scheduled maintenance tonight at 23:00 UTC.',
          },
        }
      }
      if (url === '/api/pricing') {
        return {
          data: {
            success: true,
            data: [
              {
                id: 1,
                model_name: 'claude-sonnet-4.5',
                quota_type: 0,
                model_ratio: 1.5,
                completion_ratio: 5,
                enable_groups: ['claude_special'],
                created_time: Math.floor(Date.now() / 1000) - 3600,
              },
            ],
            vendors: [],
            group_ratio: { claude_special: 0.5 },
            usable_group: {
              claude_special: { desc: 'Claude Special', ratio: 0.5 },
            },
          },
        }
      }
      return { data: { success: true, data: '' } }
    })

    renderBroadcast('/dashboard', {
      announcements_enabled: true,
      announcements: [],
    })

    expect(
      await screen.findByText('Scheduled maintenance tonight at 23:00 UTC.')
    ).toBeVisible()

    // Switch to Model Launches & Changes tab and verify new model is shown
    await user.click(
      screen.getByRole('button', { name: /Model Launches & Changes/i })
    )
    expect(await screen.findByText('claude-sonnet-4.5')).toBeVisible()
    expect(screen.getByText('$1.5 / $7.5')).toBeVisible()
    expect(screen.getByText('$3 / $15')).toBeVisible()
    expect(screen.getByText('×0.5')).toBeVisible()

    // Confirm all updates
    await user.click(
      screen.getByRole('button', { name: /I have read and confirm/i })
    )

    await waitFor(() => {
      expect(
        screen.queryByText('Platform Announcements & Model Updates')
      ).toBeNull()
    })
    expect(useNotificationStore.getState().lastReadNotice).toBe(
      'Scheduled maintenance tonight at 23:00 UTC.'
    )
    expect(useModelUpdatesStore.getState().seenFingerprint).not.toBe('')
  })

  it('suppresses modal on auth routes like /sign-in', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({
      data: { success: true, data: 'Important alert' },
    })

    renderBroadcast('/sign-in', {
      announcements_enabled: true,
      announcements: [],
    })

    await new Promise((r) => setTimeout(r, 80))
    expect(
      screen.queryByText('Platform Announcements & Model Updates')
    ).toBeNull()
  })

  it('hides remind-tomorrow button when notice_force_confirm is enabled', async () => {
    vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
      if (url === '/api/notice') {
        return { data: { success: true, data: 'Mandatory compliance policy.' } }
      }
      return { data: { success: true, data: [], vendors: [] } }
    })

    renderBroadcast('/dashboard', {
      notice_force_confirm: true,
      announcements_enabled: false,
    })

    expect(
      await screen.findByText('Mandatory compliance policy.')
    ).toBeVisible()
    expect(
      screen.queryByRole('button', { name: /Remind me tomorrow/i })
    ).toBeNull()
    expect(screen.getByText('Confirmation required')).toBeVisible()
  })

  it('groups model launches, model price drops, and group ratio drops into distinct filterable sections', async () => {
    const user = userEvent.setup()
    vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
      if (url === '/api/notice') {
        return { data: { success: true, data: '' } }
      }
      if (url === '/api/pricing') {
        return {
          data: {
            success: true,
            data: [
              {
                id: 1,
                model_name: 'claude-sonnet-4.5',
                quota_type: 0,
                model_ratio: 1.5,
                completion_ratio: 5,
                enable_groups: ['claude_special'],
              },
              {
                id: 2,
                model_name: 'deepseek-v3.2',
                quota_type: 0,
                model_ratio: 0.14,
                completion_ratio: 1.5,
                enable_groups: ['deepseek_offpeak'],
              },
            ],
            vendors: [],
            group_ratio: { claude_special: 0.55 },
            usable_group: {
              claude_special: { desc: 'Claude 特价', ratio: 0.55 },
            },
          },
        }
      }
      return { data: { success: true, data: '' } }
    })

    renderBroadcast('/dashboard', {
      announcements_enabled: false,
      model_changelogs: [
        {
          id: 'c-new',
          model_name: 'claude-sonnet-4.5',
          change_type: 'new',
          summary: 'New flagship model',
        },
        {
          id: 'c-mdrop',
          model_name: 'deepseek-v3.2',
          change_type: 'price_drop',
          old_price: '$0.43 / 1M',
          new_price: '$0.28 / 1M',
          delta_pct: -35,
        },
        {
          id: 'c-gdrop',
          group_key: 'claude_special',
          group_name: 'Claude 特价',
          change_type: 'group_ratio_drop',
          old_ratio: 0.7,
          new_ratio: 0.55,
          summary: 'Group ratio reduced for Claude special pool',
        },
      ],
    })

    // Auto-opens directly on Model Updates tab since there is no unread notice
    expect(await screen.findByText('New Model Launches')).toBeVisible()
    expect(screen.getByText('Model Price Drops')).toBeVisible()
    expect(screen.getByText('Group Ratio Drops')).toBeVisible()
    expect(screen.getAllByText('Claude 特价').length).toBeGreaterThanOrEqual(2)

    // Filter down to Group Ratio Drops only
    await user.click(screen.getByRole('button', { name: /Group Ratio Drop/i }))
    expect(screen.getByText('Group Ratio Drops')).toBeVisible()
    expect(screen.queryByText('New Model Launches')).toBeNull()
    expect(screen.queryByText('Model Price Drops')).toBeNull()
  })

  it('shows newly opened groups with their ratio and expands to list included models with discounted prices', async () => {
    const user = userEvent.setup()
    useModelUpdatesStore.setState({
      lastSnapshot: {
        'gpt-6-astra': {
          q: 0,
          mr: 5,
          cr: 5,
          mp: 0,
          g: ['default'],
        },
        'gpt-6-sol': {
          q: 0,
          mr: 1,
          cr: 5,
          mp: 0,
          g: ['default'],
        },
      },
      lastGroupRatioSnapshot: { default: 1 },
      seenFingerprint: '',
      seenEntrySignatures: [],
      dismissedUntilDate: null,
      openModalSignal: 0,
      dismissedModalSignal: 0,
      sessionClosed: false,
      pendingAcknowledge: false,
      requestedTab: null,
    })

    vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
      if (url === '/api/notice') {
        return { data: { success: true, data: '' } }
      }
      if (url === '/api/pricing') {
        return {
          data: {
            success: true,
            data: [
              {
                id: 1,
                model_name: 'gpt-6-astra',
                quota_type: 0,
                model_ratio: 5,
                completion_ratio: 5,
                enable_groups: ['default', 'GPT蒸馏专用'],
              },
              {
                id: 2,
                model_name: 'gpt-6-sol',
                quota_type: 0,
                model_ratio: 1,
                completion_ratio: 5,
                enable_groups: ['default', 'GPT蒸馏专用'],
              },
            ],
            vendors: [],
            group_ratio: { default: 1, GPT蒸馏专用: 0.1 },
            usable_group: {
              default: { desc: '', ratio: 1 },
              GPT蒸馏专用: { desc: '', ratio: 0.1 },
            },
          },
        }
      }
      return { data: { success: true, data: '' } }
    })

    renderBroadcast('/dashboard', { announcements_enabled: false })

    expect(await screen.findByText('GPT蒸馏专用')).toBeVisible()
    expect(screen.getByText('×0.1')).toBeVisible()
    expect(screen.queryByText('gpt-6-astra')).toBeNull()

    const expandBtn = screen.getByRole('button', { name: /Show 2 models/i })
    await user.click(expandBtn)

    expect(screen.getByText('gpt-6-astra')).toBeVisible()
    expect(screen.getByText('$1 / $5')).toBeVisible()
    expect(screen.getByText('gpt-6-sol')).toBeVisible()
    expect(screen.getByText('$0.2 / $1')).toBeVisible()

    await user.click(screen.getByRole('button', { name: /Hide models/i }))
    expect(screen.queryByText('gpt-6-astra')).toBeNull()
  })

  it('stays closed across route remounts after confirming mixed snapshot diffs + created_time launches and after bell reopen', async () => {
    const user = userEvent.setup()
    const recentCreatedTime = Math.floor(Date.now() / 1000) - 3600

    useModelUpdatesStore.setState({
      lastSnapshot: {
        'gpt-6-astra': {
          q: 0,
          mr: 5,
          cr: 5,
          mp: 0,
          g: ['default'],
        },
      },
      lastGroupRatioSnapshot: { default: 1 },
      seenFingerprint: '',
      seenEntrySignatures: [],
      dismissedUntilDate: null,
      openModalSignal: 0,
      dismissedModalSignal: 0,
      sessionClosed: false,
      pendingAcknowledge: false,
      requestedTab: null,
    })

    const statusPayload = {
      announcements_enabled: true,
      announcements: [
        {
          id: 3,
          content: 'Bind your email soon.',
          type: 'warning',
          publishDate: '2026-12-30T01:53:20Z',
        },
      ],
    }

    vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
      if (url === '/api/notice') {
        return { data: { success: true, data: 'System notice v1' } }
      }
      if (url === '/api/pricing') {
        return {
          data: {
            success: true,
            data: [
              {
                id: 1,
                model_name: 'gpt-6-astra',
                quota_type: 0,
                model_ratio: 5,
                completion_ratio: 5,
                enable_groups: ['default', 'GPT蒸馏专用'],
                created_time: recentCreatedTime,
              },
            ],
            vendors: [],
            group_ratio: { default: 1, GPT蒸馏专用: 0.1 },
            usable_group: {
              default: { desc: '', ratio: 1 },
              GPT蒸馏专用: { desc: '', ratio: 0.1 },
            },
          },
        }
      }
      return { data: { success: true, data: '' } }
    })

    const first = renderBroadcast('/', statusPayload)
    expect(await screen.findByText('System notice v1')).toBeVisible()

    // Confirm all (snapshot diff + created_time + notice + announcement)
    await user.click(
      screen.getByRole('button', { name: /I have read and confirm/i })
    )
    await waitFor(() => {
      expect(
        screen.queryByText('Platform Announcements & Model Updates')
      ).toBeNull()
    })
    first.unmount()

    // Switch to another route (/pricing) — must NOT re-open even though snapshot diffs vanished
    const second = renderBroadcast('/pricing', statusPayload)
    await new Promise((r) => setTimeout(r, 80))
    expect(
      screen.queryByText('Platform Announcements & Model Updates')
    ).toBeNull()

    // Manually open from top-right bell, then confirm again
    useModelUpdatesStore.getState().requestOpenModal('notice')
    expect(await screen.findByText('System notice v1')).toBeVisible()
    await user.click(
      screen.getByRole('button', { name: /I have read and confirm/i })
    )
    await waitFor(() => {
      expect(
        screen.queryByText('Platform Announcements & Model Updates')
      ).toBeNull()
    })
    second.unmount()

    // Switch to /dashboard — must STILL stay closed even though openModalSignal === 1
    const third = renderBroadcast('/dashboard', statusPayload)
    await new Promise((r) => setTimeout(r, 80))
    expect(
      screen.queryByText('Platform Announcements & Model Updates')
    ).toBeNull()
    third.unmount()
  })

  it('commits model acknowledgment when user confirms before /api/pricing finishes loading', async () => {
    const user = userEvent.setup()
    let resolvePricing!: (val: unknown) => void
    const pricingPromise = new Promise((resolve) => {
      resolvePricing = resolve
    })

    vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
      if (url === '/api/notice') {
        return { data: { success: true, data: 'Fast notice' } }
      }
      if (url === '/api/pricing') {
        return pricingPromise
      }
      return { data: { success: true, data: '' } }
    })

    const first = renderBroadcast('/', { announcements_enabled: false })
    expect(await screen.findByText('Fast notice')).toBeVisible()

    // Confirm while /api/pricing is still pending
    await user.click(
      screen.getByRole('button', { name: /I have read and confirm/i })
    )
    await waitFor(() => {
      expect(
        screen.queryByText('Platform Announcements & Model Updates')
      ).toBeNull()
    })

    // Pricing finishes loading afterwards with a recent model
    resolvePricing({
      data: {
        success: true,
        data: [
          {
            id: 1,
            model_name: 'claude-sonnet-4.5',
            quota_type: 0,
            model_ratio: 1.5,
            completion_ratio: 5,
            enable_groups: ['default'],
            created_time: Math.floor(Date.now() / 1000) - 3600,
          },
        ],
        vendors: [],
        group_ratio: { default: 1 },
        usable_group: { default: { desc: '', ratio: 1 } },
      },
    })

    await waitFor(() => {
      expect(useModelUpdatesStore.getState().pendingAcknowledge).toBe(false)
      expect(
        useModelUpdatesStore.getState().seenEntrySignatures.length
      ).toBeGreaterThan(0)
    })
    first.unmount()

    // Mounting on another route must NOT pop up
    const second = renderBroadcast('/pricing', { announcements_enabled: false })
    await new Promise((r) => setTimeout(r, 80))
    expect(
      screen.queryByText('Platform Announcements & Model Updates')
    ).toBeNull()
    second.unmount()
  })
})
