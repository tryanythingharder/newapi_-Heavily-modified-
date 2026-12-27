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
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

import type { ModelSnapshotMap } from '@/lib/model-changelog'

interface ModelUpdatesState {
  /** Last acknowledged pricing catalog snapshot for diff detection */
  lastSnapshot: ModelSnapshotMap | null
  /** Fingerprint of the last acknowledged model changelog payload */
  seenFingerprint: string
  /** "Remind me tomorrow" date string (toDateString) */
  dismissedUntilDate: string | null
  /** Monotonic counter to explicitly open the broadcast modal from any trigger */
  openModalSignal: number
  /** Optional tab requested when opening modal manually */
  requestedTab: 'notice' | 'models' | null

  seedSnapshotIfEmpty: (snapshot: ModelSnapshotMap) => void
  acknowledgeUpdates: (snapshot: ModelSnapshotMap, fingerprint: string) => void
  dismissForToday: () => void
  isDismissedToday: () => boolean
  requestOpenModal: (tab?: 'notice' | 'models') => void
}

export const useModelUpdatesStore = create<ModelUpdatesState>()(
  persist(
    (set, get) => ({
      lastSnapshot: null,
      seenFingerprint: '',
      dismissedUntilDate: null,
      openModalSignal: 0,
      requestedTab: null,

      seedSnapshotIfEmpty: (snapshot) => {
        if (get().lastSnapshot !== null) return
        if (Object.keys(snapshot).length === 0) return
        set({ lastSnapshot: snapshot })
      },

      acknowledgeUpdates: (snapshot, fingerprint) => {
        set({
          lastSnapshot:
            Object.keys(snapshot).length > 0 ? snapshot : get().lastSnapshot,
          seenFingerprint: fingerprint,
          dismissedUntilDate: null,
        })
      },

      dismissForToday: () => {
        set({ dismissedUntilDate: new Date().toDateString() })
      },

      isDismissedToday: () => {
        const d = get().dismissedUntilDate
        if (!d) return false
        return d === new Date().toDateString()
      },

      requestOpenModal: (tab) => {
        set((state) => ({
          openModalSignal: state.openModalSignal + 1,
          requestedTab: tab ?? null,
        }))
      },
    }),
    {
      name: 'model-updates-storage',
      partialize: (state) => ({
        lastSnapshot: state.lastSnapshot,
        seenFingerprint: state.seenFingerprint,
        dismissedUntilDate: state.dismissedUntilDate,
      }),
    }
  )
)
