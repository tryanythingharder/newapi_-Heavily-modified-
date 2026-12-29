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
  /** Render the full-bleed RelayCat editorial split with interactive bartender portrait. */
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
          <span className='au-ed-stat'>
            <b>{formatNumber(modelCount, locale)}</b>
            {t('Models online')}
          </span>
        )}
        {endpointCount > 0 && (
          <span className='au-ed-stat'>
            <b>{formatNumber(endpointCount, locale)}</b>
            {t('Endpoints')}
          </span>
        )}
        {daysOnline > 0 && (
          <span className='au-ed-stat'>
            <b>{formatNumber(daysOnline, locale)}</b>
            {t('Days running')}
          </span>
        )}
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

/**
 * Auth pages: unified RelayCat PageShell + FridgeHeader + warm cream Door.
 * Sign-in / sign-up render a 2-column full-bleed comic-editorial split on
 * cream paper (matching Model Plaza v7) with the interactive bartender portrait;
 * auxiliary auth flows keep the classic pinned paper note on a coloured door.
 */
export function AuthLayout(props: AuthLayoutProps) {
  const { t } = useTranslation()

  if (props.mascot) {
    const issueNo = props.mascot === 'sign-up' ? '02' : '01'
    const colophon = `${props.latin ?? 'ONE KEY. EVERY MODEL.'} · TAVERN EDITION`

    return (
      <AuthMascotProvider mode={props.mascot}>
        <PageShell className='au-page au-ed-page' broadcast={false}>
          <Door
            tone='cream'
            data-mode={props.mascot}
            className='au-ed-door'
            aria-labelledby='auth-door-title'
          >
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

            <section className='au-ed-form-pane'>
              <div className='au-ed-form-inner'>
                <div className='au-ed-hd-row'>
                  {props.noteKicker && (
                    <StickerTag
                      tone={props.mascot === 'sign-up' ? 'yellow' : 'ink'}
                      dot
                    >
                      {props.noteKicker}
                    </StickerTag>
                  )}
                  <span className='au-ed-rate-stamp' aria-hidden='true'>
                    ¥1 = $1
                  </span>
                </div>

                <h1
                  id='auth-door-title'
                  className='fz-h au-ed-h'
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
          </Door>
        </PageShell>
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
