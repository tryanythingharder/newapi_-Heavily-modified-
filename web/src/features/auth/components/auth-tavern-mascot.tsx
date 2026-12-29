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

/**
 * Borderless full-height visual-novel bartender portrait seamlessly emerging
 * from the deep velvet tavern door. Supports 6-expression switching, subtle
 * pointer parallax, elastic bounce, and side-margin comic pop sparks.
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
      transform: `perspective(1200px) rotateX(${(-py * 3.5).toFixed(2)}deg) rotateY(${(px * 4.5).toFixed(2)}deg) translate3d(${(px * 6).toFixed(1)}px, ${(py * 4).toFixed(1)}px, 0)`,
    })
  }

  const handlePointerLeave = () => {
    setTiltStyle({})
  }

  let spriteClassName = 'au-vn-sprite'
  if (bounceTick > 0) {
    spriteClassName =
      bounceTick % 2 === 1
        ? 'au-vn-sprite is-bouncing-a'
        : 'au-vn-sprite is-bouncing-b'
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
      className='au-vn-figure'
      style={customVars}
      aria-label={t('Interactive tavern bartender mascot')}
    >
      <button
        ref={stageRef}
        type='button'
        className='au-vn-btn'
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
      </button>
    </div>
  )
}

/**
 * Integrated Galgame / visual-novel dialogue console docked smoothly along the
 * bottom of the bartender stage: character nameplate, live reactive dialogue,
 * compact Tipsy Meter, and 3-cup Shot Trick mini-game.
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
      className='au-vn-box'
      aria-label={t('Interactive tavern bartender mascot')}
    >
      <div className='au-vn-box-top'>
        <span className='au-vn-nameplate'>
          <Sparkles className='size-3.5' aria-hidden='true' />
          <span>{t('Bartender')}</span>
          <span className='au-vn-nameplate-sep' aria-hidden='true'>
            ·
          </span>
          <span className='au-vn-nameplate-hint'>{t('Tap me!')}</span>
        </span>
        <span className='au-vn-pokes'>
          {t('Pokes {{count}}', { count: pokeCount })}
        </span>
      </div>

      {/* Live Reactive Visual-Novel Dialogue */}
      <div className='au-vn-line' role='status' aria-live='polite'>
        <p>{t(activeLineKey)}</p>
      </div>

      {/* Unified Tavern Bar: Tipsy Gauge + 3-Cup Shot Trick */}
      <div className='au-vn-controls'>
        <div className='au-vn-tipsy'>
          <div className='au-vn-ctrl-hd'>
            <span className='au-vn-ctrl-lab'>
              {t('Tipsy Meter')}
              <b>{tipsy}%</b>
            </span>
            {tipsy >= 100 && (
              <button
                type='button'
                className='au-vn-chip is-accent'
                onClick={handleSoberUp}
              >
                <RotateCcw className='size-3' aria-hidden='true' />
                {t('Sober up')}
              </button>
            )}
          </div>
          <div className='au-vn-track' aria-hidden='true'>
            <div
              className={tipsy >= 100 ? 'au-vn-fill is-full' : 'au-vn-fill'}
              style={{ width: `${tipsy}%` }}
            />
          </div>
        </div>

        <span className='au-vn-divider' aria-hidden='true' />

        <div className='au-vn-shots'>
          <div className='au-vn-ctrl-hd'>
            <span className='au-vn-ctrl-lab'>
              <Wine className='size-3.5' aria-hidden='true' />
              {t('Shot Trick · Pick 1 of 3')}
            </span>
            <div className='au-vn-shots-meta'>
              {safeStreak > 0 && (
                <span className='au-vn-streak'>
                  {t('Streak {{count}}', { count: safeStreak })}
                </span>
              )}
              {round.finished && (
                <button
                  type='button'
                  className='au-vn-chip'
                  onClick={handleNewRound}
                >
                  <RotateCcw className='size-3' aria-hidden='true' />
                  {t('New round')}
                </button>
              )}
            </div>
          </div>

          <div
            className='au-vn-cups'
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
                  className='au-vn-cup'
                  aria-label={cupAriaLabel}
                  onClick={() => handlePickCup(idx)}
                >
                  {cupContent}
                </button>
              )
            })}
          </div>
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
