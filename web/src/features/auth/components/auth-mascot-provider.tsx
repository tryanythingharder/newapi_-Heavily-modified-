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
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'

import { useMediaQuery } from '@/hooks/use-media-query'

import {
  AuthMascotContext,
  getResolvedMascotConfig,
  getResolvedSprites,
  type AuthMascotFormSignal,
  type AuthMascotMode,
  type MascotPose,
  type PopSpark,
  type ShotRound,
} from './auth-mascot-context'

const POP_WORDS = ['★', '♡', 'Clink!', 'Hic~', 'Pop!'] as const

const POKE_REACTIONS: ReadonlyArray<{ pose: MascotPose; line: string }> = [
  {
    pose: 'tipsy',
    line: 'Cheers! Tap a shot glass below if you dare test your luck~',
  },
  {
    pose: 'flustered',
    line: 'H-hey! Stop poking the bartender, my shawl is slipping!',
  },
  {
    pose: 'peek',
    line: 'Looking at my golden key? Sign in and you get your own!',
  },
  {
    pose: 'idle',
    line: '¥1 = $1, failed requests cost zero — best deal in the tavern.',
  },
]

function createShotRound(prevSpicy?: number): ShotRound {
  let idx = Math.floor(Math.random() * 3)
  if (prevSpicy !== undefined && idx === prevSpicy) {
    idx = (idx + 1 + Math.floor(Math.random() * 2)) % 3
  }
  return { spicyIndex: idx, revealed: [], finished: false }
}

export function AuthMascotProvider({
  mode = 'sign-in',
  children,
}: {
  mode?: AuthMascotMode
  children: ReactNode
}) {
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const sprites = useMemo(() => getResolvedSprites(), [])
  const config = useMemo(() => getResolvedMascotConfig(), [])

  const [formSignal, setFormSignalState] =
    useState<AuthMascotFormSignal>('idle')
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
  const [failedSprites, setFailedSprites] = useState<Record<string, boolean>>(
    {}
  )
  const sparkIdRef = useRef(0)

  // Preload unique expression sprites so switching poses never flickers
  useEffect(() => {
    const uniqueUrls = new Set(Object.values(sprites))
    for (const src of uniqueUrls) {
      const img = new Image()
      img.src = src
    }
  }, [sprites])

  const setFormSignal = useCallback((signal: AuthMascotFormSignal) => {
    setFormSignalState(signal)
  }, [])

  const spawnSpark = useCallback(
    (label?: string) => {
      if (reducedMotion) return
      const id = ++sparkIdRef.current
      const text = label ?? POP_WORDS[id % POP_WORDS.length]
      // Keep floating comic sparks strictly in left/right margins away from her face
      const onLeft = id % 2 === 0
      const x = onLeft ? 10 + ((id * 7) % 13) : 77 + ((id * 7) % 14)
      const y = 18 + ((id * 13) % 28)
      const rot = ((id * 19) % 20) - 10
      setSparks((prev) => [...prev.slice(-4), { id, text, x, y, rot }])
      window.setTimeout(() => {
        setSparks((prev) => prev.filter((item) => item.id !== id))
      }, 760)
    },
    [reducedMotion]
  )

  const handlePoke = useCallback(() => {
    setFormSignalState('idle')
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

    const pick = POKE_REACTIONS[(nextPoke - 1) % POKE_REACTIONS.length]
    setManualPose(pick.pose)
    setLineKey(pick.line)
  }, [pokeCount, spawnSpark, tipsy])

  const handlePickCup = useCallback(
    (index: number) => {
      if (round.finished || round.revealed.includes(index)) return
      setFormSignalState('idle')
      setBounceTick((v) => v + 1)

      const isSpicy = index === round.spicyIndex
      const nextRevealed = [...round.revealed, index]

      if (isSpicy) {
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
    },
    [round, safeStreak, spawnSpark, tipsy]
  )

  const handleNewRound = useCallback(() => {
    setFormSignalState('idle')
    setRound((prev) => createShotRound(prev.spicyIndex))
    setManualPose(tipsy >= 100 ? 'flustered' : 'idle')
    setLineKey('Glasses shuffled! Two sparkling fizzes, one fiery shot~')
  }, [tipsy])

  const handleSoberUp = useCallback(() => {
    setFormSignalState('idle')
    setTipsy(10)
    setManualPose('idle')
    setBounceTick((v) => v + 1)
    setLineKey('Phew, ice water worked! Back on duty and ready to pour.')
    spawnSpark('✨')
  }, [spawnSpark])

  const markSpriteBroken = useCallback((pose: MascotPose) => {
    setFailedSprites((prev) => ({ ...prev, [pose]: true }))
  }, [])

  const activePose: MascotPose = (() => {
    if (formSignal === 'password') return 'shy'
    if (formSignal === 'password-peek') return 'peek'
    if (formSignal === 'username') return 'greet'
    if (tipsy >= 100) return 'flustered'
    return manualPose
  })()

  const activeLineKey = (() => {
    if (formSignal === 'password') {
      return "Hands over my eyes! Type your password — I won't peek... maybe."
    }
    if (formSignal === 'password-peek') {
      return 'Hey, you clicked show password yourself — not my fault!'
    }
    if (formSignal === 'username') {
      return 'Tell me your name, and I will pour your API keys right away.'
    }
    return lineKey
  })()

  const activeSrc = sprites[activePose]
  const spriteBroken = Boolean(failedSprites[activePose])

  const value = useMemo(
    () => ({
      mode,
      formSignal,
      setFormSignal,
      activePose,
      activeSrc,
      activeLineKey,
      tipsy,
      pokeCount,
      bounceTick,
      round,
      safeStreak,
      sparks,
      spriteBroken,
      config,
      handlePoke,
      handlePickCup,
      handleNewRound,
      handleSoberUp,
      markSpriteBroken,
    }),
    [
      mode,
      formSignal,
      setFormSignal,
      activePose,
      activeSrc,
      activeLineKey,
      tipsy,
      pokeCount,
      bounceTick,
      round,
      safeStreak,
      sparks,
      spriteBroken,
      config,
      handlePoke,
      handlePickCup,
      handleNewRound,
      handleSoberUp,
      markSpriteBroken,
    ]
  )

  return (
    <AuthMascotContext.Provider value={value}>
      {children}
    </AuthMascotContext.Provider>
  )
}
