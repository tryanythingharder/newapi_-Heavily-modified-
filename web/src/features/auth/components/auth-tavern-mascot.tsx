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
import { Flame, RotateCcw, Sparkles, Wine } from 'lucide-react'
import { useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { useMediaQuery } from '@/hooks/use-media-query'

import { useAuthMascot } from './auth-mascot-context'

const CUP_TILTS = [-3.5, 1.8, -2.2] as const

/**
 * Full-height centerpiece standing character stage filling the center empty
 * space of sign-in / sign-up doors. Supports 2:3 / 3:4 full-body & knee-up
 * transparent PNG/WebP portraits anchored flush to the bottom edge.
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
  const [tiltStyle, setTiltStyle] = useState<CSSProperties>({})
  const stageRef = useRef<HTMLButtonElement>(null)

  const handlePointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    if (reducedMotion) return
    const el = stageRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const px = (e.clientX - rect.left) / rect.width - 0.5
    const py = (e.clientY - rect.top) / rect.height - 0.5
    setTiltStyle({
      transform: `perspective(1100px) rotateX(${(-py * 6).toFixed(2)}deg) rotateY(${(px * 8).toFixed(2)}deg) translateY(-4px)`,
    })
  }

  const handlePointerLeave = () => {
    setTiltStyle({})
  }

  let spriteClassName = 'au-standee-sprite'
  if (bounceTick > 0) {
    spriteClassName =
      bounceTick % 2 === 1
        ? 'au-standee-sprite is-bouncing-a'
        : 'au-standee-sprite is-bouncing-b'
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
    <div
      className='au-center-stage'
      style={customVars}
      aria-label={t('Interactive tavern bartender mascot')}
    >
      <div className='au-standee-shell'>
        <span className='au-standee-pin' aria-hidden='true' />
        <button
          ref={stageRef}
          type='button'
          className='au-standee-btn'
          onClick={handlePoke}
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
          style={tiltStyle}
          aria-label={t('Poke the tavern bartender to change expression')}
        >
          <span className={spriteClassName}>
            {!spriteBroken ? (
              <img
                src={activeSrc}
                alt={t('Tavern bartender mascot')}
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

          <span className='au-mascot-tag'>
            <Sparkles className='size-3.5' aria-hidden='true' />
            {t('Tap me!')}
          </span>
        </button>
      </div>
    </div>
  )
}

/**
 * Interactive tavern HUD docked cleanly in the left poster column (pointing
 * right toward the centerpiece standing character on desktop): comic speech
 * bubble, Tipsy Meter + 100% overload reset, and 3-cup Shot Trick mini-game.
 */
export function AuthMascotHud() {
  const { t } = useTranslation()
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
    <section
      className='au-mascot-hud'
      aria-label={t('Interactive tavern bartender mascot')}
    >
      {/* Comic Speech Bubble */}
      <div className='au-bubble' role='status' aria-live='polite'>
        <p>{t(activeLineKey)}</p>
      </div>

      {/* Tipsy Gauge */}
      <div className='au-tipsy-card'>
        <div className='au-tipsy-hd'>
          <span className='au-tipsy-lab'>
            {t('Tipsy Meter')}
            <b>{tipsy}%</b>
          </span>
          {tipsy >= 100 ? (
            <button
              type='button'
              className='au-mini-chip is-accent'
              onClick={handleSoberUp}
            >
              <RotateCcw className='size-3' aria-hidden='true' />
              {t('Sober up')}
            </button>
          ) : (
            <span className='au-tipsy-cnt'>
              {t('Pokes {{count}}', { count: pokeCount })}
            </span>
          )}
        </div>
        <div className='au-tipsy-track' aria-hidden='true'>
          <div
            className={tipsy >= 100 ? 'au-tipsy-fill is-full' : 'au-tipsy-fill'}
            style={{ width: `${tipsy}%` }}
          />
        </div>
      </div>

      {/* Mini 3-Cup Shot Trick Game */}
      <div className='au-shots-card'>
        <div className='au-shots-hd'>
          <span className='au-shots-title'>
            <Wine className='size-3.5' aria-hidden='true' />
            {t('Shot Trick · Pick 1 of 3')}
          </span>
          <div className='au-shots-meta'>
            {safeStreak > 0 && (
              <span className='au-streak-pill'>
                {t('Streak {{count}}', { count: safeStreak })}
              </span>
            )}
            {round.finished && (
              <button
                type='button'
                className='au-mini-chip'
                onClick={handleNewRound}
              >
                <RotateCcw className='size-3' aria-hidden='true' />
                {t('New round')}
              </button>
            )}
          </div>
        </div>

        <div
          className='au-shots-row'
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
                <Wine className='size-4' aria-hidden='true' />
                <span>#{idx + 1}</span>
              </>
            )
            if (isRevealed && isSpicy) {
              cupTone = 'spicy'
              cupAriaLabel = t('Spicy Shot')
              cupContent = (
                <>
                  <Flame className='size-4' aria-hidden='true' />
                  <span>{t('Spicy')}</span>
                </>
              )
            } else if (isRevealed) {
              cupTone = 'fizz'
              cupAriaLabel = t('Safe Fizz')
              cupContent = (
                <>
                  <Sparkles className='size-4' aria-hidden='true' />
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
                className='au-cup'
                style={{ '--r': `${CUP_TILTS[idx]}deg` } as CSSProperties}
                aria-label={cupAriaLabel}
                onClick={() => handlePickCup(idx)}
              >
                {cupContent}
              </button>
            )
          })}
        </div>
      </div>
    </section>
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
