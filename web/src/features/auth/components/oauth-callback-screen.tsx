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
import { Loader2, Send, Shield, UserRound, type LucideIcon } from 'lucide-react'
import { useMemo, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'

import { IconGithub, IconLinuxDo, IconWeChat } from '@/assets/brand-icons'

import { AuthLayout } from '../auth-layout'

type OAuthCallbackScreenProps = {
  provider: string
  mode: 'login' | 'bind' | 'verify'
}

type ProviderMeta = {
  label: string
  Icon: LucideIcon | ((props: { className?: string }) => React.JSX.Element)
  /** Magnet fill and icon colour, as on the sign-in note. */
  color?: string
  foreground?: string
}

const providerDictionary: Record<string, ProviderMeta> = {
  github: {
    label: 'GitHub',
    Icon: (props: { className?: string }) => (
      <IconGithub className={props.className} focusable='false' />
    ),
    color: '#0a0a0a',
    foreground: '#f2efe6',
  },
  oidc: { label: 'OIDC', Icon: Shield, color: '#2f6bd9', foreground: '#fff' },
  linuxdo: {
    label: 'LinuxDO',
    Icon: (props: { className?: string }) => (
      <IconLinuxDo className={props.className} focusable='false' />
    ),
    color: '#f2efe6',
  },
  telegram: {
    label: 'Telegram',
    Icon: Send,
    color: '#29a9eb',
    foreground: '#fff',
  },
  wechat: {
    label: 'WeChat',
    Icon: (props: { className?: string }) => (
      <IconWeChat className={props.className} focusable='false' />
    ),
    color: '#07c160',
    foreground: '#fff',
  },
}

export function OAuthCallbackScreen({
  provider,
  mode,
}: OAuthCallbackScreenProps) {
  const { t } = useTranslation()
  const { label, Icon, color, foreground } = useMemo(() => {
    const normalized = provider?.toLowerCase() ?? ''
    return (
      providerDictionary[normalized] || {
        label: 'account',
        Icon: UserRound,
        color: undefined,
        foreground: undefined,
      }
    )
  }, [provider])

  const providerLabel = t(label)
  let headline = t('Signing you in with {{provider}}', {
    provider: providerLabel,
  })
  let description = t('Hang tight while we finish connecting your account.')
  let secondaryNote = t(
    "You'll be redirected automatically. You can return to the previous page if nothing happens after a few seconds."
  )
  if (mode === 'bind') {
    headline = t('Binding your {{provider}} account', {
      provider: providerLabel,
    })
    description = t(
      'Hang tight while we securely link this account to your profile.'
    )
  }
  if (mode === 'verify') {
    headline = t('Verifying your {{provider}} account', {
      provider: providerLabel,
    })
    description = t('Confirming the account linked to your profile.')
  }
  if (mode !== 'login') {
    secondaryNote = t('Return to the original window to continue.')
  }

  const magnetStyle = {
    '--mag': color ?? 'var(--yellow)',
    '--mag-fg': foreground ?? 'var(--ink)',
  } as CSSProperties

  return (
    <AuthLayout
      tone='orange'
      latin='ALMOST THERE.'
      title={headline}
      compactTitle
      text={description}
      noteKicker={providerLabel}
    >
      <div className='au-status' role='status' aria-live='polite'>
        <span
          className='fz-magnet-disc au-wobble'
          style={magnetStyle}
          aria-hidden='true'
        >
          <Icon />
        </span>
        <span className='au-status-line'>
          <Loader2 className='size-4 animate-spin' aria-hidden='true' />
          {t('Processing OAuth response...')}
        </span>
        <p>{secondaryNote}</p>
        <p>
          {t(
            'This may take a few moments while we validate the request and update your session.'
          )}
        </p>
      </div>
    </AuthLayout>
  )
}
