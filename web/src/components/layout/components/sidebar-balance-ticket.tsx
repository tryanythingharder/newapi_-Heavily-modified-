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
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { useIsSidebarModuleVisible } from '@/hooks/use-sidebar-config'
import { formatQuota } from '@/lib/format'
import { useAuthStore } from '@/stores/auth-store'

/** Balance ticket pinned to the foot of the sidebar door; opens the wallet. */
export function SidebarBalanceTicket() {
  const { t } = useTranslation()
  const quota = useAuthStore((s) => s.auth.user?.quota)
  const walletVisible = useIsSidebarModuleVisible('/wallet')
  if (!walletVisible || quota == null) return null

  return (
    <Link to='/wallet' className='fxc-side-ticket' aria-label={t('Wallet')}>
      <span className='fxc-side-ticket-k'>
        <span>{t('Balance')}</span>
        <span aria-hidden='true'>→</span>
      </span>
      <span className='fxc-side-ticket-v'>{formatQuota(Number(quota))}</span>
    </Link>
  )
}
