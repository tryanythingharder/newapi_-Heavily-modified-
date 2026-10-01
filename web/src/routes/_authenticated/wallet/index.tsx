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
import { createFileRoute } from '@tanstack/react-router'
import { useCallback, useEffect } from 'react'
import { z } from 'zod'

import { Wallet } from '@/features/wallet'

const walletSearchSchema = z.object({
  show_history: z.boolean().optional(),
  ldxp_code: z.unknown().optional(),
})

export const Route = createFileRoute('/_authenticated/wallet/')({
  component: RouteComponent,
  validateSearch: walletSearchSchema,
})

function RouteComponent() {
  const { show_history, ldxp_code } = Route.useSearch()
  const navigate = Route.useNavigate()
  const clearPaymentReturn = useCallback(async () => {
    const url = new URL(window.location.href)
    url.searchParams.delete('ldxp_code')
    url.searchParams.delete('show_history')
    window.history.replaceState(
      window.history.state,
      '',
      `${url.pathname}${url.search}${url.hash}`
    )
    await navigate({
      replace: true,
      search: (previous) => ({
        ...previous,
        ldxp_code: undefined,
        show_history: undefined,
      }),
    })
  }, [navigate])

  useEffect(() => {
    // Retired return links may still carry bearer codes; never redeem or retain them.
    if (ldxp_code !== undefined) void clearPaymentReturn()
  }, [ldxp_code, clearPaymentReturn])

  return (
    <Wallet
      initialShowHistory={show_history}
      clearPaymentReturn={clearPaymentReturn}
    />
  )
}
