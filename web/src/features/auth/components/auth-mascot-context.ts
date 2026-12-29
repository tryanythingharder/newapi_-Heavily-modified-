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
import { createContext, useContext } from 'react'

export type AuthMascotFormSignal =
  | 'idle'
  | 'username'
  | 'password'
  | 'password-peek'

export type AuthMascotMode = 'sign-in' | 'sign-up'

export type MascotPose =
  | 'idle'
  | 'tipsy'
  | 'shy'
  | 'flustered'
  | 'greet'
  | 'peek'

export type MascotSpriteMap = Record<MascotPose, string>

export type MascotRuntimeConfig = {
  /** Additional scale multiplier on the standing artwork (default 1). */
  scale?: number
  /** Vertical offset in px (+ moves down, - moves up; default 0). */
  offsetY?: number
  /** Max stage width in px on wide desktop screens (default 620). */
  maxWidth?: number
  /** Toggle silhouette drop-shadow behind transparent artwork (default true). */
  dropShadow?: boolean
}

export type ShotRound = {
  spicyIndex: number
  revealed: number[]
  finished: boolean
}

export type PopSpark = {
  id: number
  text: string
  x: number
  y: number
  rot: number
}

export type AuthMascotContextValue = {
  mode: AuthMascotMode
  formSignal: AuthMascotFormSignal
  setFormSignal: (signal: AuthMascotFormSignal) => void
  activePose: MascotPose
  activeSrc: string
  activeLineKey: string
  tipsy: number
  pokeCount: number
  bounceTick: number
  round: ShotRound
  safeStreak: number
  sparks: PopSpark[]
  spriteBroken: boolean
  config: MascotRuntimeConfig
  handlePoke: () => void
  handlePickCup: (index: number) => void
  handleNewRound: () => void
  handleSoberUp: () => void
  markSpriteBroken: (pose: MascotPose) => void
}

declare global {
  interface Window {
    /** Optional site-level sprite overrides (injectable via CustomHeadHtml). */
    __RELAY_MASCOT_SPRITES__?: Partial<MascotSpriteMap>
    /** Optional visual tuning overrides for custom full-body standing art. */
    __RELAY_MASCOT_CONFIG__?: MascotRuntimeConfig
  }
}

export const MASCOT_SPRITE_VERSION = '20261229'

export const DEFAULT_SPRITES: MascotSpriteMap = {
  idle: `/mascot/tavern-idle.webp?v=${MASCOT_SPRITE_VERSION}`,
  tipsy: `/mascot/tavern-tipsy.webp?v=${MASCOT_SPRITE_VERSION}`,
  shy: `/mascot/tavern-shy.webp?v=${MASCOT_SPRITE_VERSION}`,
  flustered: `/mascot/tavern-flustered.webp?v=${MASCOT_SPRITE_VERSION}`,
  greet: `/mascot/tavern-greet.webp?v=${MASCOT_SPRITE_VERSION}`,
  peek: `/mascot/tavern-peek.webp?v=${MASCOT_SPRITE_VERSION}`,
}

export function getResolvedSprites(): MascotSpriteMap {
  if (typeof window === 'undefined') return DEFAULT_SPRITES
  const overrides = window.__RELAY_MASCOT_SPRITES__
  if (!overrides) return DEFAULT_SPRITES
  const idle = overrides.idle || DEFAULT_SPRITES.idle
  const tipsy = overrides.tipsy || DEFAULT_SPRITES.tipsy
  return {
    idle,
    tipsy,
    shy: overrides.shy || DEFAULT_SPRITES.shy,
    flustered: overrides.flustered || DEFAULT_SPRITES.flustered,
    greet: overrides.greet || (overrides.idle ? idle : DEFAULT_SPRITES.greet),
    peek: overrides.peek || (overrides.tipsy ? tipsy : DEFAULT_SPRITES.peek),
  }
}

export function getResolvedMascotConfig(): MascotRuntimeConfig {
  if (typeof window === 'undefined') return {}
  return window.__RELAY_MASCOT_CONFIG__ ?? {}
}

const NOOP = () => {}

const DEFAULT_ROUND: ShotRound = {
  spicyIndex: 0,
  revealed: [],
  finished: false,
}

export const AuthMascotContext = createContext<AuthMascotContextValue>({
  mode: 'sign-in',
  formSignal: 'idle',
  setFormSignal: NOOP,
  activePose: 'idle',
  activeSrc: DEFAULT_SPRITES.idle,
  activeLineKey: 'Welcome back! One key unlocks every model on tap tonight.',
  tipsy: 15,
  pokeCount: 0,
  bounceTick: 0,
  round: DEFAULT_ROUND,
  safeStreak: 0,
  sparks: [],
  spriteBroken: false,
  config: {},
  handlePoke: NOOP,
  handlePickCup: NOOP,
  handleNewRound: NOOP,
  handleSoberUp: NOOP,
  markSpriteBroken: NOOP,
})

export function useAuthMascot() {
  return useContext(AuthMascotContext)
}
