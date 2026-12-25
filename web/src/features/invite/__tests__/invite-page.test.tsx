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
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { transferAffiliateQuota } from '@/features/wallet/api'
import { getAffiliateRebates, getSelf } from '@/lib/api'

import { InvitePage } from '../index'

vi.mock('@/lib/api', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/api')>()
  return {
    ...original,
    getSelf: vi.fn(),
    getAffiliateRebates: vi.fn(),
  }
})

vi.mock('@/features/wallet/api', () => ({
  transferAffiliateQuota: vi.fn(),
}))

const mockedGetSelf = vi.mocked(getSelf)
const mockedGetAffiliateRebates = vi.mocked(getAffiliateRebates)
const mockedTransfer = vi.mocked(transferAffiliateQuota)

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(() => {
  document.documentElement.classList.remove('fxc-on')
})

describe('InvitePage', () => {
  it('renders invite code, empty rebates state, and disables transfer when available quota is zero', async () => {
    mockedGetSelf.mockResolvedValue({
      success: true,
      data: {
        aff_code: 'INV2026',
        aff_count: 0,
        aff_quota: 0,
        aff_history_quota: 0,
      },
    } as never)
    mockedGetAffiliateRebates.mockResolvedValue({
      success: true,
      data: { items: [], pending_quota: 0 },
    } as never)

    render(<InvitePage />)

    expect(await screen.findByText('INV2026')).toBeVisible()
    expect(
      screen.getByText('No rebates yet. Share your link to get started.')
    ).toBeVisible()
    expect(
      screen.getByRole('button', { name: 'Transfer to Balance' })
    ).toBeDisabled()
  })

  it('shows rebate table statuses and enables transfer when affiliate quota is available', async () => {
    mockedGetSelf.mockResolvedValue({
      success: true,
      data: {
        aff_code: 'GOLD99',
        aff_count: 3,
        aff_quota: 500_000,
        aff_history_quota: 1_500_000,
      },
    } as never)
    mockedGetAffiliateRebates.mockResolvedValue({
      success: true,
      data: {
        pending_quota: 250_000,
        items: [
          {
            id: 1,
            invitee: 'alice',
            base_quota: 5_000_000,
            rate: 10,
            rebate_quota: 500_000,
            status: 2,
            created_time: 1_700_000_000,
          },
          {
            id: 2,
            invitee: 'bob',
            base_quota: 2_500_000,
            rate: 10,
            rebate_quota: 250_000,
            status: 1,
            created_time: 1_700_050_000,
          },
          {
            id: 3,
            invitee: 'carol',
            base_quota: 1_000_000,
            rate: 10,
            rebate_quota: 100_000,
            status: 3,
            created_time: 1_700_080_000,
          },
        ],
      },
    } as never)
    mockedTransfer.mockResolvedValue({ success: true } as never)

    const user = userEvent.setup()
    render(<InvitePage />)

    expect(await screen.findByText('alice')).toBeVisible()
    expect(screen.getByText('Credited')).toBeVisible()
    expect(screen.getAllByText('Settling').length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText('Canceled')).toBeVisible()

    const transferBtn = screen.getByRole('button', {
      name: 'Transfer to Balance',
    })
    expect(transferBtn).toBeEnabled()
    await user.click(transferBtn)

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeVisible()
    })
  })
})
