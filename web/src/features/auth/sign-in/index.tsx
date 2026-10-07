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

  return (
    <AuthLayout
      metaLabel='ISSUE 02 — WELCOME BACK'
      quoteLabel='欢迎回来 — WELCOME BACK'
      quoteTitle={
        <>
          一个 Key，
          <br />
          <span className='text-primary'>所有模型</span>
          <br />
          <span
            className='text-transparent'
            style={{ WebkitTextStroke: '2px var(--background)' }}
          >
            随取随用。
          </span>
        </>
      }
      quoteText='登录后创建令牌、监控用量、管理余额。全部上架模型已就位，价格与倍率公开可查。'
    >
      <div className='w-full'>
        <span className='mb-4 inline-block font-mono text-[10.5px] font-bold tracking-[0.14em] text-muted-foreground uppercase'>
          SIGN IN — 登录
        </span>
        <h1 className='font-display text-4xl font-black tracking-[-0.02em]'>
          {t('Sign in')}
        </h1>
        {showRegister && (
          <p className='text-muted-foreground mt-2.5 text-sm'>
            {t("Don't have an account?")}{' '}
            <Link
              to='/sign-up'
              className='text-primary font-bold underline underline-offset-4 hover:opacity-80'
            >
              {t('Sign up')}
            </Link>
          </p>
        )}

        <div className='mt-8'>
          <UserAuthForm redirectTo={redirect} />
        </div>

        <TermsFooter
          variant='sign-in'
          status={status}
          className='mt-6 text-center'
        />
      </div>
    </AuthLayout>
  )
}
