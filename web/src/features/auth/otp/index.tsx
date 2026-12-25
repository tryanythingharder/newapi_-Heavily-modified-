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
import { ShieldCheck } from 'lucide-react'
import type { CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'

import { AuthLayout } from '../auth-layout'
import { OtpForm } from './components/otp-form'

export function Otp() {
  const { t } = useTranslation()
  return (
    <AuthLayout
      tone='orange'
      latin='TWO-STEP CHECK.'
      title={t('Security verification')}
      text={t('Verify your identity to finish signing in.')}
      noteKicker={t('Complete sign-in')}
      pin='#9be7c4'
    >
      <div className='au-status'>
        <span
          className='fz-magnet-disc au-wobble'
          style={{ '--mag': 'var(--yellow)' } as CSSProperties}
          aria-hidden='true'
        >
          <ShieldCheck />
        </span>
        <span className='au-status-line'>
          {t('Waiting for your verification')}
        </span>
        <p>
          {t(
            'Use the verification note on screen: an authenticator code, a backup code or your Passkey.'
          )}
        </p>
        <p>
          {t('Session expired?')}{' '}
          <Link to='/sign-in' className='fz-link'>
            {t('Re-login')}
          </Link>
        </p>
      </div>
      <OtpForm />
    </AuthLayout>
  )
}
