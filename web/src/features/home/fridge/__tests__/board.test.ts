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
import { describe, expect, test } from 'vitest'

import { boardReducer, EMPTY_BOARD, type Board } from '../board'

function apply(...actions: Parameters<typeof boardReducer>[1][]): Board {
  return actions.reduce(boardReducer, EMPTY_BOARD)
}

describe('fridge display board', () => {
  test('toggling a magnet in single mode replaces the one on the display', () => {
    const board = apply({ type: 'toggle', id: 'openai' }, { type: 'toggle', id: 'anthropic' })
    expect(board.slots).toEqual(['anthropic', null, null])
  })

  test('toggling the magnet already on the display takes it off', () => {
    const board = apply({ type: 'toggle', id: 'openai' }, { type: 'toggle', id: 'openai' })
    expect(board.slots).toEqual([null, null, null])
  })

  test('compare mode fills empty slots, then replaces the oldest magnet', () => {
    const board = apply(
      { type: 'compare', on: true },
      { type: 'toggle', id: 'openai' },
      { type: 'toggle', id: 'google' },
      { type: 'toggle', id: 'deepseek' },
      { type: 'toggle', id: 'qwen' }
    )
    expect(board.slots).toEqual(['qwen', 'google', 'deepseek'])
  })

  test('dropping a magnet onto a slot moves it out of its previous slot', () => {
    const board = apply(
      { type: 'compare', on: true },
      { type: 'stick', id: 'openai', slot: 0 },
      { type: 'stick', id: 'openai', slot: 2 }
    )
    expect(board.slots).toEqual([null, null, 'openai'])
  })

  test('a drop outside the single slot range lands on the only visible slot', () => {
    const board = apply({ type: 'stick', id: 'xai', slot: 2 })
    expect(board.slots).toEqual(['xai', null, null])
  })

  test('leaving compare mode keeps only the newest magnet in the first slot', () => {
    const board = apply(
      { type: 'compare', on: true },
      { type: 'toggle', id: 'openai' },
      { type: 'toggle', id: 'google' },
      { type: 'compare', on: false }
    )
    expect(board).toMatchObject({ compare: false, slots: ['google', null, null] })
  })
})
