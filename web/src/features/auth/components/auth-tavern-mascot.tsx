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
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from 'react'
import { useTranslation } from 'react-i18next'

import { useMediaQuery } from '@/hooks/use-media-query'

import { useAuthMascot } from './auth-mascot-context'

export type MascotPose = 'idle' | 'tipsy' | 'shy' | 'flustered'

export type MascotSpriteMap = Record<MascotPose, string>

declare global {
  interface Window {
    /** Optional site-level sprite overrides (can be injected via CustomHeadHtml). */
    __RELAY_MASCOT_SPRITES__?: Partial<MascotSpriteMap>
  }
}

const DEFAULT_SPRITES: MascotSpriteMap = {
  idle: '/mascot/tavern-idle.webp',
  tipsy: '/mascot/tavern-tipsy.webp',
  shy: '/mascot/tavern-shy.webp',
  flustered: '/mascot/tavern-flustered.webp',
}

function getResolvedSprites(): MascotSpriteMap {
  if (typeof window === 'undefined') return DEFAULT_SPRITES
  const overrides = window.__RELAY_MASCOT_SPRITES__
  if (!overrides) return DEFAULT_SPRITES
  return {
    idle: overrides.idle || DEFAULT_SPRITES.idle,
    tipsy: overrides.tipsy || DEFAULT_SPRITES.tipsy,
    shy: overrides.shy || DEFAULT_SPRITES.shy,
    flustered: overrides.flustered || DEFAULT_SPRITES.flustered,
  }
}

const POP_WORDS = ['★', '♡', 'Clink!', 'Hic~', 'Pop!'] as const

const CUP_TILTS = [-4, 2, -2.5] as const

type CupOutcome = 'fizz' | 'spicy'

type ShotRound = {
  spicyIndex: number
  revealed: number[]
  finished: boolean
}

function createShotRound(prevSpicy?: number): ShotRound {
  let idx = Math.floor(Math.random() * 3)
  if (prevSpicy !== undefined && idx === prevSpicy) {
    idx = (idx + 1 + Math.floor(Math.random() * 2)) % 3
  }
  return { spicyIndex: idx, revealed: [], finished: false }
}

type PopSpark = {
  id: number
  text: string
  x: number
  y: number
  rot: number
}

export interface AuthTavernMascotProps {
  mode: 'sign-in' | 'sign-up'
}

/**
 * Interactive die-cut fridge-sticker tavern bartender mascot for sign-in /
 * sign-up pages. Supports click-to-poke expressions & banter, tipsy gauge
 * overload easter egg, automatic eye-covering on password focus, a 3-cup
 * "Shot Trick" mini-game, pointer 3D tilt, and drop-in sprite overrides.
 */
export function AuthTavernMascot({ mode }: AuthTavernMascotProps) {
  const { t } = useTranslation()
  const { formSignal, setFormSignal } = useAuthMascot()
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const sprites = useMemo(() => getResolvedSprites(), [])

  const [manualPose, setManualPose] = useState<MascotPose>('idle')
  const [tipsy, setTipsy] = useState(15)
  const [pokeCount, setPokeCount] = useState(0)
  const [bounceTick, setBounceTick] = useState(0)
  const [lineKey, setLineKey] = useState<string>(() =>
    mode === 'sign-up'
      ? 'First round is on the house — grab a key and pull up a stool!'
      : 'Welcome back! One key unlocks every model on tap tonight.'
  )
  const [round, setRound] = useState<ShotRound>(() => createShotRound())
  const [safeStreak, setSafeStreak] = useState(0)
  const [sparks, setSparks] = useState<PopSpark[]>([])
  const [tiltStyle, setTiltStyle] = useState<CSSProperties>({})
  const [failedSprites, setFailedSprites] = useState<Record<string, boolean>>(
    {}
  )
  const sparkIdRef = useRef(0)
  const stageRef = useRef<HTMLButtonElement>(null)

  // Preload all 4 expression WebPs so pose switches are instant
  useEffect(() => {
    for (const src of Object.values(sprites)) {
      const img = new Image()
      img.src = src
    }
  }, [sprites])

  const spawnSpark = useCallback(
    (label?: string) => {
      if (reducedMotion) return
      const id = ++sparkIdRef.current
      const text = label ?? POP_WORDS[id % POP_WORDS.length]
      const x = 18 + ((id * 29) % 64)
      const y = 10 + ((id * 17) % 34)
      const rot = ((id * 19) % 24) - 12
      setSparks((prev) => [...prev.slice(-4), { id, text, x, y, rot }])
      window.setTimeout(() => {
        setSparks((prev) => prev.filter((item) => item.id !== id))
      }, 760)
    },
    [reducedMotion]
  )

  const activePose: MascotPose = (() => {
    if (formSignal === 'password') return 'shy'
    if (formSignal === 'password-peek') return 'tipsy'
    if (tipsy >= 100) return 'flustered'
    return manualPose
  })()

  const activeLine = (() => {
    if (formSignal === 'password') {
      return t(
        "Hands over my eyes! Type your password — I won't peek... maybe."
      )
    }
    if (formSignal === 'password-peek') {
      return t('Hey, you clicked show password yourself — not my fault!')
    }
    if (formSignal === 'username') {
      return t('Tell me your name, and I will pour your API keys right away.')
    }
    return t(lineKey)
  })()

  const handlePoke = () => {
    setFormSignal('idle')
    const nextPoke = pokeCount + 1
    setPokeCount(nextPoke)
    setBounceTick((v) => v + 1)
    spawnSpark()

    const nextTipsy = Math.min(100, tipsy + 12)
    setTipsy(nextTipsy)

    if (nextTipsy >= 100) {
      setManualPose('flustered')
      setLineKey(
        'Whoa— room is spinning! Hit sober up before I spill the tokens!'
      )
      return
    }

    const pokeReactions: Array<{ pose: MascotPose; line: string }> = [
      {
        pose: 'tipsy',
        line: 'Cheers! Tap a shot glass below if you dare test your luck~',
      },
      {
        pose: 'flustered',
        line: 'H-hey! Stop poking the bartender, my bow tie is crooked!',
      },
      {
        pose: 'shy',
        line: 'Looking at my key brooch? Sign in and you get your own!',
      },
      {
        pose: 'idle',
        line: '¥1 = $1, failed requests cost zero — best deal in the tavern.',
      },
    ]
    const pick = pokeReactions[(nextPoke - 1) % pokeReactions.length]
    setManualPose(pick.pose)
    setLineKey(pick.line)
  }

  const handlePickCup = (index: number) => {
    if (round.finished || round.revealed.includes(index)) return
    setFormSignal('idle')
    setBounceTick((v) => v + 1)

    const outcome: CupOutcome = index === round.spicyIndex ? 'spicy' : 'fizz'
    const nextRevealed = [...round.revealed, index]

    if (outcome === 'spicy') {
      const nextTipsy = Math.min(100, tipsy + 42)
      setTipsy(nextTipsy)
      setSafeStreak(0)
      setManualPose('flustered')
      setLineKey(
        nextTipsy >= 100
          ? 'Whoa— room is spinning! Hit sober up before I spill the tokens!'
          : 'Busted! That was the fiery house special — cheeks are burning!'
      )
      setRound({
        spicyIndex: round.spicyIndex,
        revealed: [0, 1, 2],
        finished: true,
      })
      spawnSpark('🔥')
      return
    }

    const nextStreak = safeStreak + 1
    const nextTipsy = Math.min(100, tipsy + 18)
    const clearedSafeCups = nextRevealed.length >= 2
    setTipsy(nextTipsy)
    setSafeStreak(nextStreak)
    setManualPose(nextTipsy >= 100 ? 'flustered' : 'tipsy')
    setLineKey(
      clearedSafeCups
        ? 'Clean sweep! Dodged the spicy shot — cheers to sharp instincts!'
        : 'Safe sparkling fizz! Wanna push your luck on another glass?'
    )
    setRound({
      spicyIndex: round.spicyIndex,
      revealed: clearedSafeCups ? [0, 1, 2] : nextRevealed,
      finished: clearedSafeCups,
    })
    spawnSpark('🥂')
  }

  const handleNewRound = () => {
    setFormSignal('idle')
    setRound((prev) => createShotRound(prev.spicyIndex))
    setManualPose(tipsy >= 100 ? 'flustered' : 'idle')
    setLineKey('Glasses shuffled! Two sparkling fizzes, one fiery shot~')
  }

  const handleSoberUp = () => {
    setFormSignal('idle')
    setTipsy(10)
    setManualPose('idle')
    setBounceTick((v) => v + 1)
    setLineKey('Phew, ice water worked! Back on duty and ready to pour.')
    spawnSpark('✨')
  }

  const handlePointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    if (reducedMotion) return
    const el = stageRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const px = (e.clientX - rect.left) / rect.width - 0.5
    const py = (e.clientY - rect.top) / rect.height - 0.5
    setTiltStyle({
      transform: `perspective(680px) rotateX(${(-py * 12).toFixed(2)}deg) rotateY(${(px * 14).toFixed(2)}deg) translateY(-3px)`,
    })
  }

  const handlePointerLeave = () => {
    setTiltStyle({})
  }

  const activeSrc = sprites[activePose]
  const spriteBroken = Boolean(failedSprites[activePose])
  let spriteClassName = 'au-mascot-sprite'
  if (bounceTick > 0) {
    spriteClassName =
      bounceTick % 2 === 1
        ? 'au-mascot-sprite is-bouncing-a'
        : 'au-mascot-sprite is-bouncing-b'
  }

  return (
    <section
      className='au-mascot'
      aria-label={t('Interactive tavern bartender mascot')}
    >
      <div className='au-mascot-fig'>
        <button
          ref={stageRef}
          type='button'
          className='au-mascot-btn'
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
                width={240}
                height={240}
                draggable={false}
                onError={() =>
                  setFailedSprites((prev) => ({ ...prev, [activePose]: true }))
                }
              />
            ) : (
              <span className='au-mascot-fallback' aria-hidden='true'>
                <Wine className='size-10' />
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

        <span className='au-mascot-tag'>
          <Sparkles className='size-3' aria-hidden='true' />
          {t('Tap me!')}
        </span>
      </div>

      <div className='au-mascot-deck'>
        {/* Comic Speech Bubble */}
        <div className='au-bubble' role='status' aria-live='polite'>
          <p>{activeLine}</p>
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
              className={
                tipsy >= 100 ? 'au-tipsy-fill is-full' : 'au-tipsy-fill'
              }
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
      </div>
    </section>
  )
}
