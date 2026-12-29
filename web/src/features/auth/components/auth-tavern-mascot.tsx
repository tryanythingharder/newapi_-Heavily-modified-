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
import { Flame, RotateCcw, Sparkles, Wine, X } from 'lucide-react'
import { useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { useMediaQuery } from '@/hooks/use-media-query'

import { useAuthMascot } from './auth-mascot-context'

/**
 * Full-bleed razor-sharp editorial portrait stage occupying the entire left
 * half of the sign-in / sign-up split screen. Supports all 6 reactive poses,
 * subtle cursor micro-parallax, click spring bounce, and side-margin sparks.
 */
export function AuthMascotStage() {
  const { t } = useTranslation()
  const {
    activePose,
    activeSrc,
    bounceTick,
    sparks,
    spriteBroken,
    config,
    handlePoke,
    markSpriteBroken,
  } = useAuthMascot()
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const [parallaxStyle, setParallaxStyle] = useState<CSSProperties>({})
  const stageRef = useRef<HTMLButtonElement>(null)

  const handlePointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    if (reducedMotion) return
    const el = stageRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const px = (e.clientX - rect.left) / rect.width - 0.5
    const py = (e.clientY - rect.top) / rect.height - 0.5
    setParallaxStyle({
      transform: `translate3d(${(-px * 8).toFixed(1)}px, ${(-py * 6).toFixed(1)}px, 0) scale(1.018)`,
    })
  }

  const handlePointerLeave = () => {
    setParallaxStyle({})
  }

  let spriteClassName = 'au-ed-sprite'
  if (bounceTick > 0) {
    spriteClassName =
      bounceTick % 2 === 1
        ? 'au-ed-sprite is-bouncing-a'
        : 'au-ed-sprite is-bouncing-b'
  }
  if (config.dropShadow === false) {
    spriteClassName += ' no-shadow'
  }

  const customVars: CSSProperties = {
    ...(config.scale !== undefined
      ? ({ '--mascot-scale': String(config.scale) } as CSSProperties)
      : {}),
    ...(config.offsetY !== undefined
      ? ({ '--mascot-y': `${config.offsetY}px` } as CSSProperties)
      : {}),
    ...(config.maxWidth !== undefined
      ? ({ '--mascot-max-w': `${config.maxWidth}px` } as CSSProperties)
      : {}),
  }

  return (
    <div className='au-ed-portrait' style={customVars}>
      <button
        ref={stageRef}
        type='button'
        className='au-ed-portrait-btn'
        onClick={handlePoke}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        aria-label={t('Poke the tavern bartender to change expression')}
      >
        <span className={spriteClassName}>
          {!spriteBroken ? (
            <img
              src={activeSrc}
              alt={t('Tavern bartender mascot')}
              style={parallaxStyle}
              draggable={false}
              onError={() => markSpriteBroken(activePose)}
            />
          ) : (
            <span className='au-mascot-fallback' aria-hidden='true'>
              <Wine className='size-14' />
            </span>
          )}
        </span>

        {sparks.map((s) => (
          <span
            key={s.id}
            className='au-mascot-spark'
            aria-hidden='true'
            style={
              {
                left: `${s.x}%`,
                top: `${s.y}%`,
                '--sr': `${s.rot}deg`,
              } as CSSProperties
            }
          >
            {s.text}
          </span>
        ))}
      </button>
    </div>
  )
}

/**
 * Whisper-clean floating frosted speech dock at the bottom of the editorial
 * art pane. Keeps resting state ultra-minimal (one line + "Try a shot" pill),
 * with a smooth expandable tray for the Tipsy Meter and 3-cup Shot Trick game.
 */
export function AuthMascotHud() {
  const { t } = useTranslation()
  const [trayOpen, setTrayOpen] = useState(false)
  const {
    activeLineKey,
    tipsy,
    pokeCount,
    round,
    safeStreak,
    handlePickCup,
    handleNewRound,
    handleSoberUp,
  } = useAuthMascot()

  return (
    <div className='au-ed-dock'>
      {trayOpen && (
        <div className='au-ed-tray' aria-label={t('Shot Trick · Pick 1 of 3')}>
          <div className='au-ed-tray-hd'>
            <div className='au-ed-tray-meta'>
              <span className='au-ed-tray-lab'>
                {t('Tipsy Meter')}
                <b>{tipsy}%</b>
              </span>
              <span className='au-ed-tray-sep' aria-hidden='true'>
                ·
              </span>
              <span className='au-ed-tray-pokes'>
                {t('Pokes {{count}}', { count: pokeCount })}
              </span>
              {safeStreak > 0 && (
                <span className='au-ed-streak'>
                  {t('Streak {{count}}', { count: safeStreak })}
                </span>
              )}
            </div>
            <div className='au-ed-tray-actions'>
              {round.finished && (
                <button
                  type='button'
                  className='au-ed-chip'
                  onClick={handleNewRound}
                >
                  <RotateCcw className='size-3' aria-hidden='true' />
                  {t('New round')}
                </button>
              )}
              <button
                type='button'
                className='au-ed-close'
                onClick={() => setTrayOpen(false)}
                aria-label={t('Close')}
              >
                <X className='size-3.5' aria-hidden='true' />
              </button>
            </div>
          </div>

          <div className='au-ed-track' aria-hidden='true'>
            <div
              className={tipsy >= 100 ? 'au-ed-fill is-full' : 'au-ed-fill'}
              style={{ width: `${tipsy}%` }}
            />
          </div>

          <div
            className='au-ed-cups'
            role='group'
            aria-label={t('Shot Trick · Pick 1 of 3')}
          >
            {[0, 1, 2].map((idx) => {
              const isRevealed = round.revealed.includes(idx)
              const isSpicy = idx === round.spicyIndex
              let cupTone = 'closed'
              let cupAriaLabel = t('Pick glass {{num}}', { num: idx + 1 })
              let cupContent = (
                <>
                  <Wine className='size-3.5' aria-hidden='true' />
                  <span>#{idx + 1}</span>
                </>
              )
              if (isRevealed && isSpicy) {
                cupTone = 'spicy'
                cupAriaLabel = t('Spicy Shot')
                cupContent = (
                  <>
                    <Flame className='size-3.5' aria-hidden='true' />
                    <span>{t('Spicy')}</span>
                  </>
                )
              } else if (isRevealed) {
                cupTone = 'fizz'
                cupAriaLabel = t('Safe Fizz')
                cupContent = (
                  <>
                    <Sparkles className='size-3.5' aria-hidden='true' />
                    <span>{t('Safe')}</span>
                  </>
                )
              }
              return (
                <button
                  key={idx}
                  type='button'
                  disabled={isRevealed || round.finished}
                  data-tone={cupTone}
                  className='au-ed-cup'
                  aria-label={cupAriaLabel}
                  onClick={() => handlePickCup(idx)}
                >
                  {cupContent}
                </button>
              )
            })}
          </div>
        </div>
      )}

      <div className='au-ed-speech' role='status' aria-live='polite'>
        <div className='au-ed-speech-left'>
          <span
            className={tipsy >= 100 ? 'au-ed-dot is-hot' : 'au-ed-dot'}
            aria-hidden='true'
          />
          <p className='au-ed-speech-text'>{t(activeLineKey)}</p>
        </div>

        <div className='au-ed-speech-right'>
          {tipsy >= 100 && (
            <button
              type='button'
              className='au-ed-pill is-wine'
              onClick={handleSoberUp}
            >
              <RotateCcw className='size-3' aria-hidden='true' />
              {t('Sober up')}
            </button>
          )}
          <button
            type='button'
            className={trayOpen ? 'au-ed-pill is-active' : 'au-ed-pill'}
            aria-expanded={trayOpen}
            onClick={() => setTrayOpen((v) => !v)}
          >
            <Wine className='size-3.5' aria-hidden='true' />
            <span>{t('Try a shot')}</span>
          </button>
        </div>
      </div>
    </div>
  )
}

/** Combined standalone mascot block (stage + HUD) for tests or compact layouts. */
export function AuthTavernMascot() {
  return (
    <div className='au-mascot-combined'>
      <AuthMascotStage />
      <AuthMascotHud />
    </div>
  )
}
