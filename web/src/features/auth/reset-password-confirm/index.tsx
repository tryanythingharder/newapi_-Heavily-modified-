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
import { useNavigate } from '@tanstack/react-router'
import { ArrowRight, CheckIcon, CopyIcon, Loader2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Field, FridgeInput, StickerButton } from '@/components/fridge'
import { useCountdown } from '@/hooks/use-countdown'
import { api } from '@/lib/api'
import { copyToClipboard } from '@/lib/copy-to-clipboard'
import { handleServerError } from '@/lib/handle-server-error'
import { AuthOperationError } from '@/lib/secure-verification'
import { createServerError } from '@/lib/server-error-message'

import { AuthLayout } from '../auth-layout'

export type ResetPasswordSearchParams = {
  email?: string
  token?: string
}

type ResetPasswordConfirmProps = ResetPasswordSearchParams

export function ResetPasswordConfirm({
  email,
  token,
}: ResetPasswordConfirmProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [newPassword, setNewPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [copied, setCopied] = useState(false)
  const {
    secondsLeft,
    isActive,
    start: startCountdown,
  } = useCountdown({ initialSeconds: 30 })

  const isValidResetLink = Boolean(email && token)

  async function handleSubmit() {
    if (!isValidResetLink || !email || !token) {
      toast.error(t('Invalid reset link, please request a new password reset'))
      return
    }

    startCountdown()
    setLoading(true)
    try {
      const res = await api.post('/api/user/reset', { email, token }, {
        skipBusinessError: true,
      } as Record<string, unknown>)

      if (res?.data?.success) {
        const password = res.data.data
        setNewPassword(password)
        const copySuccess = await copyToClipboard(password)
        if (copySuccess) {
          toast.success(
            t('Password reset and copied to clipboard: {{password}}', {
              password,
            })
          )
        } else {
          toast.success(t('Password reset: {{password}}', { password }))
        }
      } else {
        handleServerError(createServerError(res.data, t('Request failed')))
      }
    } catch (error) {
      handleServerError(AuthOperationError.from(error))
    } finally {
      setLoading(false)
    }
  }

  async function handleCopy() {
    if (!newPassword) return

    const copySuccess = await copyToClipboard(newPassword)
    if (copySuccess) {
      setCopied(true)
      toast.success(
        t('Password copied to clipboard: {{password}}', {
          password: newPassword,
        })
      )
      setTimeout(() => setCopied(false), 2000)
    }
  }

  let submitLabel = t('auth.resetPasswordConfirm.confirm')
  if (isActive) {
    submitLabel = t('auth.resetPasswordConfirm.retry', {
      seconds: secondsLeft,
    })
  }

  return (
    <AuthLayout
      tone='cream'
      latin='NEW PASSWORD.'
      title={t('Reset password')}
      text={
        newPassword
          ? t('auth.resetPasswordConfirm.success')
          : t('auth.resetPasswordConfirm.description')
      }
      noteTone='yellow'
      ticket
      noteKicker={newPassword ? t('Done') : t('Reset link')}
    >
      <div className='au-form'>
        {!isValidResetLink && (
          <div role='alert' className='au-alert'>
            <b aria-hidden='true'>!</b>
            <span>
              {t('Invalid reset link, please request a new password reset.')}
            </span>
          </div>
        )}

        <Field id='reset-email' label={t('Email')}>
          <FridgeInput
            id='reset-email'
            type='email'
            autoComplete='username'
            value={email || ''}
            disabled
            placeholder={t('Waiting for email...')}
          />
        </Field>

        {newPassword && (
          <Field
            id='reset-new-password'
            label={t('New password')}
            hint={t('Password has been copied to clipboard')}
          >
            <div className='au-secret'>
              <FridgeInput
                id='reset-new-password'
                mono
                value={newPassword}
                disabled
              />
              <StickerButton
                type='button'
                tone='cream'
                className='h-12 w-12 px-0'
                aria-label={t('Copy')}
                onClick={handleCopy}
              >
                {copied ? <CheckIcon /> : <CopyIcon />}
              </StickerButton>
            </div>
          </Field>
        )}

        {newPassword ? (
          <StickerButton
            type='button'
            tone='ink'
            size='lg'
            block
            className='mt-1'
            onClick={() => navigate({ to: '/sign-in', replace: true })}
          >
            {t('auth.resetPasswordConfirm.backToLogin')}
            <ArrowRight />
          </StickerButton>
        ) : (
          <StickerButton
            type='button'
            tone='ink'
            size='lg'
            block
            className='mt-1'
            onClick={handleSubmit}
            disabled={loading || isActive || !isValidResetLink}
          >
            {loading && <Loader2 className='animate-spin' />}
            {submitLabel}
          </StickerButton>
        )}

        {!newPassword && (
          <StickerButton
            type='button'
            tone='ghost'
            size='sm'
            className='justify-self-center'
            onClick={() => navigate({ to: '/sign-in', replace: true })}
          >
            {t('Back to login')}
          </StickerButton>
        )}
      </div>
    </AuthLayout>
  )
}
