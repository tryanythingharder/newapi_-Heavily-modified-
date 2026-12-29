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
import './auth-door.css'
import { Menu } from '@base-ui/react/menu'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Check, Globe } from 'lucide-react'
import { useState, type CSSProperties, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import {
  Door,
  PageShell,
  PaperCard,
  StickerTag,
  type DoorTone,
  type PaperTone,
} from '@/components/fridge'
import { LANG_SHORT } from '@/components/fridge/chrome'
import { getPricing } from '@/features/pricing/api'
import { useInterfaceLanguage } from '@/hooks/use-interface-language'
import { useStatus } from '@/hooks/use-status'
import { useSystemConfig } from '@/hooks/use-system-config'
import { INTERFACE_LANGUAGE_OPTIONS, toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'

import { AuthMascotProvider } from './components/auth-mascot-provider'
import { AuthMascotHud, AuthMascotStage } from './components/auth-tavern-mascot'

type AuthLayoutProps = {
  /** The pinned note's content (form, status, result). */
  children: ReactNode
  /** Door colour. */
  tone?: DoorTone
  /** Latin caps line above the headline (brand copy, stays English). */
  latin?: string
  /** Poster headline on the door. */
  title?: ReactNode
  /** Smaller headline, for long sentences. */
  compactTitle?: boolean
  /** Copy under the headline. */
  text?: ReactNode
  /** Kicker sticker at the top of the note. */
  noteKicker?: ReactNode
  /** Right side of the note's top row (e.g. "No account? Sign up"). */
  noteAside?: ReactNode
  noteTone?: PaperTone
  /** Draw the note as a ticket with punched notches. */
  ticket?: boolean
  /** Magnet colour pinning the note. */
  pin?: string
  /** Show the three live service figures on the door (sign in / sign up). */
  figures?: boolean
  /** Render the Tokyo Editorial full-bleed tavern mascot layout on sign-in / sign-up. */
  mascot?: 'sign-in' | 'sign-up'
}

/** Real uptime in days from /api/status.start_time; 0 when unknown. */
function useDaysOnline() {
  const { status } = useStatus()
  const startTime = Number(status?.start_time ?? 0)
  if (startTime <= 0) return 0
  return Math.max(1, Math.floor((Date.now() - startTime * 1000) / 86400000))
}

/** Models, endpoints and days online: all live data (/api/pricing + /api/status). */
function ServiceFigures({ editorial = false }: { editorial?: boolean }) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const { data: pricing } = useQuery({
    queryKey: ['home-ticker-pricing'],
    queryFn: getPricing,
    staleTime: 5 * 60 * 1000,
  })
  const modelCount = pricing?.data?.length ?? 0
  const endpointCount = Object.keys(pricing?.supported_endpoint ?? {}).length
  const daysOnline = useDaysOnline()

  if (editorial) {
    return (
      <div className='au-ed-meta' aria-label={t('Service figures')}>
        {modelCount > 0 && (
          <span>
            <b>{formatNumber(modelCount, locale)}</b>
            {t('Models online')}
          </span>
        )}
        {endpointCount > 0 && (
          <span>
            <b>{formatNumber(endpointCount, locale)}</b>
            {t('Endpoints')}
          </span>
        )}
        <span>
          <b>¥1 = $1</b>
        </span>
      </div>
    )
  }

  const figures = [
    {
      key: 'models',
      value: modelCount,
      label: t('Models online'),
      tone: 'paper',
    },
    {
      key: 'endpoints',
      value: endpointCount,
      label: t('Endpoints'),
      tone: 'yellow',
    },
    { key: 'days', value: daysOnline, label: t('Days running'), tone: 'mint' },
  ] as const
  return (
    <ul className='au-figs' aria-label={t('Service figures')}>
      {figures.map((f, i) => (
        <li
          key={f.key}
          className='au-fig'
          data-tone={f.tone}
          style={{ '--r': `${[-3, 2, -1.5][i]}deg` } as CSSProperties}
        >
          <b>{f.value > 0 ? formatNumber(f.value, locale) : '—'}</b>
          <span>{f.label}</span>
        </li>
      ))}
    </ul>
  )
}

function EditorialBrand() {
  const { systemName, logo, loading, logoLoaded } = useSystemConfig()
  const [failedLogo, setFailedLogo] = useState<string | null>(null)
  const showImage = Boolean(
    logo && !loading && logoLoaded && failedLogo !== logo
  )
  const brand = systemName || 'New API'
  const monogram = brand.slice(0, 1).toUpperCase()

  return (
    <Link to='/' className='au-ed-brand'>
      <span className='au-ed-brand-mark' aria-hidden='true'>
        {showImage ? (
          <img src={logo} alt='' onError={() => setFailedLogo(logo ?? null)} />
        ) : (
          monogram
        )}
      </span>
      <span className='au-ed-brand-name'>{brand}</span>
    </Link>
  )
}

function EditorialLanguageMenu() {
  const { t } = useTranslation()
  const { currentLanguage, handleChangeLanguage } = useInterfaceLanguage()

  return (
    <Menu.Root modal={false}>
      <Menu.Trigger
        className='au-ed-lang-btn'
        aria-label={t('Change language')}
      >
        <Globe className='size-3.5' aria-hidden='true' />
        <span>{LANG_SHORT[currentLanguage] ?? 'EN'}</span>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner className='au-ed-menu-pos' align='end' sideOffset={8}>
          <Menu.Popup className='au-ed-menu'>
            <div className='au-ed-menu-hd'>{t('Language')}</div>
            {INTERFACE_LANGUAGE_OPTIONS.map((lang) => (
              <Menu.Item
                key={lang.code}
                className='au-ed-menu-item'
                data-checked={currentLanguage === lang.code || undefined}
                onClick={() => handleChangeLanguage(lang.code)}
              >
                <span className='au-ed-menu-code'>{LANG_SHORT[lang.code]}</span>
                <span>{lang.label}</span>
                {currentLanguage === lang.code && (
                  <Check className='au-ed-menu-check size-3.5' />
                )}
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}

function EditorialTopBar() {
  const { t } = useTranslation()
  const { status } = useStatus()
  const docsLink = status?.docs_link || status?.data?.docs_link || ''

  return (
    <header className='au-ed-topbar'>
      <EditorialBrand />
      <nav className='au-ed-nav' aria-label={t('Primary navigation')}>
        <Link to='/' className='au-ed-nav-link'>
          {t('Home')}
        </Link>
        <Link to='/pricing' className='au-ed-nav-link'>
          {t('Model Square')}
        </Link>
        {docsLink && (
          <a
            href={docsLink}
            target='_blank'
            rel='noopener noreferrer'
            className='au-ed-nav-link'
          >
            {t('Docs')}
          </a>
        )}
        <EditorialLanguageMenu />
      </nav>
    </header>
  )
}

/**
 * Auth pages: Tokyo Editorial full-bleed split screen for sign-in / sign-up
 * with interactive bartender portrait, and classic fridge-door card for
 * auxiliary auth flows (forgot/reset password, OTP, OAuth callbacks).
 */
export function AuthLayout(props: AuthLayoutProps) {
  const { t } = useTranslation()

  if (props.mascot) {
    const issueNo = props.mascot === 'sign-up' ? '02' : '01'
    const colophon = `${props.latin ?? 'ONE KEY. EVERY MODEL.'} · TAVERN EDITION`

    return (
      <AuthMascotProvider mode={props.mascot}>
        <div className='fridge-ui au-ed-shell' data-mode={props.mascot}>
          <EditorialTopBar />
          <main className='au-ed-main'>
            <section
              className='au-ed-art'
              aria-label={t('Interactive tavern bartender mascot')}
            >
              <span className='au-ed-wm-num' aria-hidden='true'>
                {issueNo}
              </span>
              <span className='au-ed-wm-vert' aria-hidden='true'>
                {colophon}
              </span>
              <AuthMascotStage />
              <AuthMascotHud />
            </section>

            <section
              className='au-ed-form-pane'
              aria-labelledby='auth-door-title'
            >
              <div className='au-ed-form-inner'>
                {props.noteKicker && (
                  <div className='au-ed-kicker'>{props.noteKicker}</div>
                )}
                <h1
                  id='auth-door-title'
                  className='au-ed-h'
                  data-compact={props.compactTitle || undefined}
                >
                  {props.title ?? t('Every model, one key')}
                </h1>
                {props.text && <p className='au-ed-sub'>{props.text}</p>}
                {props.figures && <ServiceFigures editorial />}

                <div className='au-ed-body'>{props.children}</div>

                {props.noteAside && (
                  <div className='au-ed-switch'>{props.noteAside}</div>
                )}
              </div>
            </section>
          </main>
        </div>
      </AuthMascotProvider>
    )
  }

  const tone = props.tone ?? 'orange'
  return (
    <PageShell className='au-page' broadcast={false}>
      <Door tone={tone} className='au-door' aria-labelledby='auth-door-title'>
        <div className='au-poster'>
          <span className='fz-lat' aria-hidden='true'>
            {props.latin ?? 'ONE KEY. EVERY MODEL.'}
          </span>
          <h1
            id='auth-door-title'
            className='fz-h au-h'
            data-compact={props.compactTitle || undefined}
          >
            {props.title ?? t('Every model, one key')}
          </h1>
          {props.text && <p className='fz-sub au-sub'>{props.text}</p>}
          {props.figures && <ServiceFigures />}
        </div>
        <div className='au-note-wrap'>
          <PaperCard
            className='au-note'
            tone={props.noteTone ?? 'paper'}
            ticket={props.ticket}
            pin={props.pin ?? true}
            pinRing
            tilt={-0.8}
          >
            {(props.noteKicker || props.noteAside) && (
              <div className='au-note-hd'>
                {props.noteKicker ? (
                  <StickerTag tone='ink' dot>
                    {props.noteKicker}
                  </StickerTag>
                ) : (
                  <span />
                )}
                {props.noteAside && (
                  <span className='au-note-aside'>{props.noteAside}</span>
                )}
              </div>
            )}
            {props.children}
          </PaperCard>
        </div>
      </Door>
    </PageShell>
  )
}
