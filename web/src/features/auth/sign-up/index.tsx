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

import { useStatus } from '@/hooks/use-status'

import { AuthLayout } from '../auth-layout'
import { TermsFooter } from '../components/terms-footer'
import { SignUpForm } from './components/sign-up-form'

export function SignUp() {
  const { t } = useTranslation()
  const { status } = useStatus()

  return (
    <AuthLayout
      metaLabel='ISSUE 02 — GET STARTED'
      quoteLabel='开启使用 — GET STARTED'
      quoteTitle={
        <>
          一个账号，
          <br />
          <span className='text-primary'>即刻</span>
          <br />
          <span
            className='text-transparent'
            style={{ WebkitTextStroke: '2px var(--background)' }}
          >
            开工。
          </span>
        </>
      }
      quoteText='注册后即可创建 API 令牌，调用全部上架模型。按量计费，价格与倍率公开可查。'
    >
      <div className='w-full'>
        <span className='mb-4 inline-block font-mono text-[10.5px] font-bold tracking-[0.14em] text-muted-foreground uppercase'>
          SIGN UP — 注册
        </span>
        <h1 className='font-display text-4xl font-black tracking-[-0.02em]'>
          {t('Create an account')}
        </h1>
        <p className='text-muted-foreground mt-2.5 text-sm'>
          {t('Already have an account?')}{' '}
          <Link
            to='/sign-in'
            className='text-primary font-bold underline underline-offset-4 hover:opacity-80'
          >
            {t('Sign in')}
          </Link>
        </p>

        <div className='mt-8'>
          <SignUpForm />
        </div>

        <TermsFooter
          variant='sign-up'
          status={status}
          className='mt-6 text-center'
        />
      </div>
    </AuthLayout>
  )
}
