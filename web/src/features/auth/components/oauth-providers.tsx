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
import { KeyRound, Loader2, ShieldCheck } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import {
  IconDiscord,
  IconGithub,
  IconLinuxDo,
  IconTelegram,
  IconWeChat,
} from '@/assets/brand-icons'
import { MagnetButton } from '@/components/fridge'
import { cn } from '@/lib/utils'

import { useOAuthLogin } from '../hooks/use-oauth-login'
import type { SystemStatus } from '../types'

type OAuthProvidersProps = {
  status: SystemStatus | null
  disabled?: boolean
  className?: string
  onWeChatLogin?: () => void
  isWeChatLoading?: boolean
  redirectTo?: string
  /** Draw the dashed "or" divider above the magnets. */
  withDivider?: boolean
  /** Passkey sign-in, drawn as the first magnet (state is owned by the form). */
  passkey?: {
    label: string
    onClick: () => void
    disabled: boolean
    loading: boolean
  }
}

type ProviderButton = {
  key: string
  /** Full action name, used as the accessible name and tooltip. */
  label: string
  /** Short caption under the magnet. */
  caption: string
  onClick: () => void
  icon: ReactNode
  /** Magnet fill / icon colour. */
  color: string
  foreground?: string
  disabled?: boolean
  /** Ignore the shared disabled flags (the passkey owns its own state). */
  ownDisabled?: boolean
}

/** Fills for magnets without a brand colour (OIDC, custom providers). */
const SPARE_COLORS = ['#ff8fc7', '#9be7c4', '#ffd23f', '#2f6bd9', '#f2efe6']

/** First letter of a provider name, for magnets without a brand icon. */
function monogram(name: string) {
  return [...name.trim()][0]?.toUpperCase() ?? '?'
}

export function OAuthProviders({
  status,
  disabled = false,
  className,
  onWeChatLogin,
  isWeChatLoading = false,
  redirectTo,
  withDivider = false,
  passkey,
}: OAuthProvidersProps) {
  const { t } = useTranslation()
  const {
    isLoading,
    githubButtonText,
    githubButtonDisabled,
    handleGitHubLogin,
    handleDiscordLogin,
    handleOIDCLogin,
    handleLinuxDOLogin,
    handleTelegramLogin,
    handleCustomOAuthLogin,
  } = useOAuthLogin(status, redirectTo)

  const providerButtons: ProviderButton[] = []

  if (passkey) {
    providerButtons.push({
      key: 'passkey',
      label: passkey.label,
      caption: 'Passkey',
      onClick: passkey.onClick,
      icon: passkey.loading ? (
        <Loader2 className='animate-spin' />
      ) : (
        <KeyRound />
      ),
      color: '#ffd23f',
      disabled: passkey.disabled,
      ownDisabled: true,
    })
  }

  if (status?.wechat_login && onWeChatLogin) {
    providerButtons.push({
      key: 'wechat',
      label: t('Continue with WeChat'),
      caption: 'WeChat',
      onClick: onWeChatLogin,
      icon: <IconWeChat />,
      color: '#07c160',
      foreground: '#fff',
      disabled: isWeChatLoading,
    })
  }

  if (status?.github_oauth) {
    providerButtons.push({
      key: 'github',
      label: githubButtonText || t('Continue with GitHub'),
      caption: 'GitHub',
      onClick: handleGitHubLogin,
      icon: <IconGithub />,
      color: '#0a0a0a',
      foreground: '#f2efe6',
      disabled: githubButtonDisabled,
    })
  }

  if (status?.discord_oauth) {
    providerButtons.push({
      key: 'discord',
      label: t('Continue with Discord'),
      caption: 'Discord',
      onClick: handleDiscordLogin,
      icon: <IconDiscord />,
      color: '#5865f2',
      foreground: '#fff',
    })
  }

  if (status?.oidc_enabled) {
    const oidcDisplayName = status.oidc_display_name?.trim() || 'OIDC'
    providerButtons.push({
      key: 'oidc',
      label: t('Continue with {{name}}', {
        name: oidcDisplayName,
      }),
      caption: oidcDisplayName,
      onClick: handleOIDCLogin,
      icon: <ShieldCheck />,
      color: '#2f6bd9',
      foreground: '#fff',
    })
  }

  if (status?.linuxdo_oauth) {
    providerButtons.push({
      key: 'linuxdo',
      label: t('Continue with LinuxDO'),
      caption: 'LinuxDO',
      onClick: handleLinuxDOLogin,
      icon: <IconLinuxDo />,
      color: '#f2efe6',
    })
  }

  if (status?.telegram_oauth) {
    providerButtons.push({
      key: 'telegram',
      label: t('Continue with Telegram'),
      caption: 'Telegram',
      onClick: handleTelegramLogin,
      icon: <IconTelegram />,
      color: '#29a9eb',
      foreground: '#fff',
    })
  }

  // Custom OAuth providers
  const customProviders = status?.custom_oauth_providers
  if (customProviders && customProviders.length > 0) {
    customProviders.forEach((provider, index) => {
      providerButtons.push({
        key: `custom-${provider.slug}`,
        label: t('Continue with {{name}}', { name: provider.name }),
        caption: provider.name,
        onClick: () => handleCustomOAuthLogin(provider),
        icon: monogram(provider.name),
        color: SPARE_COLORS[index % SPARE_COLORS.length],
      })
    })
  }

  if (providerButtons.length === 0) return null

  return (
    <div className={cn('grid gap-4', className)}>
      {withDivider && <div className='fz-or'>{t('Or stick a magnet')}</div>}
      <div className='fz-magnets'>
        {providerButtons.map((provider, index) => (
          <MagnetButton
            key={provider.key}
            type='button'
            aria-label={provider.label}
            title={provider.label}
            label={provider.caption}
            icon={provider.icon}
            color={provider.color}
            foreground={provider.foreground}
            tilt={[-4, 3, -2, 4, -3, 2][index % 6]}
            disabled={
              provider.ownDisabled
                ? provider.disabled
                : disabled || isLoading || provider.disabled
            }
            onClick={provider.onClick}
          />
        ))}
      </div>
    </div>
  )
}
