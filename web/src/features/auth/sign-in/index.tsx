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
import { Link, useSearch } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { useStatus } from '@/hooks/use-status'

import { AuthLayout } from '../auth-layout'
import { TermsFooter } from '../components/terms-footer'
import { UserAuthForm } from './components/user-auth-form'

export function SignIn() {
  const { t } = useTranslation()
  const { redirect } = useSearch({ from: '/(auth)/sign-in' })
  const { status } = useStatus()
  const showRegister =
    !status?.self_use_mode_enabled && status?.register_enabled !== false
  const hasLegalConsentCheckbox = Boolean(
    status?.user_agreement_enabled || status?.privacy_policy_enabled
  )

  return (
    <AuthLayout
      tone='orange'
      latin='ONE KEY. EVERY MODEL.'
      title={t('Welcome back')}
      text={t(
        'Sign in to create keys, watch usage and top up. Every listed model is ready, with public prices and ratios.'
      )}
      figures
      mascot='sign-in'
      noteKicker={t('Sign in')}
      noteAside={
        showRegister && (
          <>
            {t("Don't have an account?")}{' '}
            <Link to='/sign-up' className='fz-link'>
              {t('Sign up')}
            </Link>
          </>
        )
      }
    >
      <UserAuthForm redirectTo={redirect} />
      {!hasLegalConsentCheckbox && (
        <TermsFooter variant='sign-in' status={status} className='au-terms' />
      )}
    </AuthLayout>
  )
}
