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

import type {
  GroupRatioSnapshotMap,
  ModelSnapshotMap,
} from '@/lib/model-changelog'

interface ModelUpdatesState {
  /** Last acknowledged pricing catalog snapshot for diff detection */
  lastSnapshot: ModelSnapshotMap | null
  /** Last acknowledged group ratio map for detecting group multiplier drops */
  lastGroupRatioSnapshot: GroupRatioSnapshotMap | null
  /** Fingerprint of the last acknowledged model changelog payload */
  seenFingerprint: string
  /** "Remind me tomorrow" date string (toDateString) */
  dismissedUntilDate: string | null
  /** Monotonic counter to explicitly open the broadcast modal from any trigger */
  openModalSignal: number
  /** Optional tab requested when opening modal manually */
  requestedTab: 'notice' | 'models' | null

  seedSnapshotIfEmpty: (
    snapshot: ModelSnapshotMap,
    groupRatios?: GroupRatioSnapshotMap
  ) => void
  acknowledgeUpdates: (
    snapshot: ModelSnapshotMap,
    fingerprint: string,
    groupRatios?: GroupRatioSnapshotMap
  ) => void
  dismissForToday: () => void
  isDismissedToday: () => boolean
  requestOpenModal: (tab?: 'notice' | 'models') => void
}

export const useModelUpdatesStore = create<ModelUpdatesState>()(
  persist(
    (set, get) => ({
      lastSnapshot: null,
      lastGroupRatioSnapshot: null,
      seenFingerprint: '',
      dismissedUntilDate: null,
      openModalSignal: 0,
      requestedTab: null,

      seedSnapshotIfEmpty: (snapshot, groupRatios) => {
        const cur = get()
        const updates: Partial<ModelUpdatesState> = {}
        if (cur.lastSnapshot === null && Object.keys(snapshot).length > 0) {
          updates.lastSnapshot = snapshot
        }
        if (
          cur.lastGroupRatioSnapshot === null &&
          groupRatios &&
          Object.keys(groupRatios).length > 0
        ) {
          updates.lastGroupRatioSnapshot = groupRatios
        }
        if (Object.keys(updates).length > 0) {
          set(updates)
        }
      },

      acknowledgeUpdates: (snapshot, fingerprint, groupRatios) => {
        const cur = get()
        set({
          lastSnapshot:
            Object.keys(snapshot).length > 0 ? snapshot : cur.lastSnapshot,
          lastGroupRatioSnapshot:
            groupRatios && Object.keys(groupRatios).length > 0
              ? groupRatios
              : cur.lastGroupRatioSnapshot,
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
        lastGroupRatioSnapshot: state.lastGroupRatioSnapshot,
        seenFingerprint: state.seenFingerprint,
        dismissedUntilDate: state.dismissedUntilDate,
      }),
    }
  )
)
