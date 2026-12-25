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
import type { BoardState } from './types'

export const SLOT_COUNT = 3

/** Board state plus the order magnets were stuck, to replace the oldest. */
export type Board = BoardState & { stamps: number[] }

export type BoardAction =
  | { type: 'stick'; id: string; slot: number }
  | { type: 'unstick'; id: string }
  | { type: 'toggle'; id: string }
  | { type: 'compare'; on: boolean }

export const EMPTY_BOARD: Board = {
  slots: Array<string | null>(SLOT_COUNT).fill(null),
  stamps: Array<number>(SLOT_COUNT).fill(0),
  compare: false,
}

function without(board: Board, id: string): Board {
  const i = board.slots.indexOf(id)
  if (i < 0) return board
  const slots = [...board.slots]
  const stamps = [...board.stamps]
  slots[i] = null
  stamps[i] = 0
  return { ...board, slots, stamps }
}

function stick(board: Board, id: string, slot: number): Board {
  const next = without(board, id)
  const slots = [...next.slots]
  const stamps = [...next.stamps]
  slots[slot] = id
  stamps[slot] = Math.max(...board.stamps) + 1
  return { ...next, slots, stamps }
}

/**
 * Single mode uses slot 0. Compare mode fills the first empty slot and
 * replaces the oldest magnet once all three are taken. Leaving compare mode
 * keeps only the most recent magnet, moved to slot 0.
 */
export function boardReducer(board: Board, action: BoardAction): Board {
  switch (action.type) {
    case 'stick': {
      const max = board.compare ? SLOT_COUNT - 1 : 0
      return stick(board, action.id, Math.min(Math.max(action.slot, 0), max))
    }
    case 'unstick':
      return without(board, action.id)
    case 'toggle': {
      if (board.slots.includes(action.id)) return without(board, action.id)
      if (!board.compare) return stick(board, action.id, 0)
      const empty = board.slots.indexOf(null)
      if (empty >= 0) return stick(board, action.id, empty)
      const oldest = board.stamps.indexOf(Math.min(...board.stamps))
      return stick(board, action.id, oldest)
    }
    case 'compare': {
      if (action.on === board.compare) return board
      if (action.on) return { ...board, compare: true }
      const newest = board.stamps.indexOf(Math.max(...board.stamps))
      const keep = board.slots[newest]
      return {
        compare: false,
        slots: [keep, ...Array<string | null>(SLOT_COUNT - 1).fill(null)],
        stamps: [keep ? board.stamps[newest] : 0, ...Array<number>(SLOT_COUNT - 1).fill(0)],
      }
    }
  }
}
