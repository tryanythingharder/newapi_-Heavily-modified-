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

/** Which vendor sits in each display slot. React owns this state. */
export type BoardState = {
  slots: (string | null)[]
  compare: boolean
}

export type EngineLabels = { clack: string; snap: string }

export type FridgeEngineOptions = {
  providers: { id: string; bg: string; fg: string; acc: string }[]
  defaultPalette: { bg: string; fg: string; acc: string }
  /** key of the "free key" glyph magnet in magnet-geometry.json */
  ctaKey: string
  reducedMotion: boolean
  labels: EngineLabels
  onStick: (id: string, slot: number) => void
  onUnstick: (id: string) => void
  onDoorDrop: (id: string) => void
  onRerouteStep: (step: number) => void
  onCtaPopped: () => void
  onCtaPulled: () => void
}

export type FridgeEngine = {
  setBoard: (state: BoardState) => void
  setSound: (on: boolean) => void
  setLabels: (labels: EngineLabels) => void
  playReroute: () => void
  resetReroute: (animate: boolean) => void
  knock: (anchor: Element) => void
  dispose: () => void
}
