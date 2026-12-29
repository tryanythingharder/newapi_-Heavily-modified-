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
import { useQuery } from '@tanstack/react-query'
import type { CSSProperties, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import {
  Door,
  PageShell,
  PaperCard,
  StickerTag,
  type DoorTone,
  type PaperTone,
} from '@/components/fridge'
import { getPricing } from '@/features/pricing/api'
import { useStatus } from '@/hooks/use-status'
import { toIntlLocale } from '@/i18n/languages'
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
  /** Render the interactive tavern bartender mascot on sign-in / sign-up. */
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
function ServiceFigures({ compact = false }: { compact?: boolean }) {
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

  if (compact) {
    const items: string[] = []
    if (modelCount > 0) {
      items.push(`${formatNumber(modelCount, locale)} ${t('Models online')}`)
    }
    if (endpointCount > 0) {
      items.push(`${formatNumber(endpointCount, locale)} ${t('Endpoints')}`)
    }
    if (daysOnline > 0 && items.length < 2) {
      items.push(`${formatNumber(daysOnline, locale)} ${t('Days running')}`)
    }
    if (items.length === 0) return null
    return (
      <span className='au-vn-pill' aria-label={t('Service figures')}>
        <span className='au-vn-pill-dot' aria-hidden='true' />
        {items.join(' · ')}
      </span>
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

/**
 * Auth pages on the fridge door: a poster headline on the left and the form
 * as a paper note pinned by a magnet on the right, under the sticker header.
 * Sign-in / sign-up render a 2-column velvet-wine visual-novel tavern stage.
 */
export function AuthLayout(props: AuthLayoutProps) {
  const { t } = useTranslation()
  const isMascot = Boolean(props.mascot)
  const tone: DoorTone = isMascot ? 'ink' : (props.tone ?? 'orange')
  const defaultPin = props.mascot === 'sign-up' ? '#e2a63b' : true
  const inner = (
    <PageShell className='au-page' broadcast={false}>
      <Door
        tone={tone}
        data-mascot-mode={props.mascot}
        className={isMascot ? 'au-door has-mascot' : 'au-door'}
        aria-labelledby='auth-door-title'
      >
        {isMascot ? (
          <div className='au-vn-stage'>
            <header className='au-vn-masthead'>
              <div className='au-vn-eyebrow-row'>
                <span className='au-vn-lat' aria-hidden='true'>
                  {props.latin ?? 'ONE KEY. EVERY MODEL.'}
                </span>
                {props.figures && <ServiceFigures compact />}
              </div>
              <h1
                id='auth-door-title'
                className='fz-h au-vn-h'
                data-compact={props.compactTitle || undefined}
              >
                {props.title ?? t('Every model, one key')}
              </h1>
              {props.text && <p className='au-vn-sub'>{props.text}</p>}
            </header>
            <AuthMascotStage />
            <AuthMascotHud />
          </div>
        ) : (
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
        )}
        <div className='au-note-wrap'>
          <PaperCard
            className='au-note'
            tone={props.noteTone ?? 'paper'}
            ticket={props.ticket}
            pin={props.pin ?? defaultPin}
            pinRing
            tilt={-0.6}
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

  return props.mascot ? (
    <AuthMascotProvider mode={props.mascot}>{inner}</AuthMascotProvider>
  ) : (
    inner
  )
}
