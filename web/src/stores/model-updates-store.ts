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

const MAX_SEEN_SIGNATURES = 500

interface ModelUpdatesState {
  /** Last acknowledged pricing catalog snapshot for diff detection */
  lastSnapshot: ModelSnapshotMap | null
  /** Last acknowledged group ratio map for detecting group multiplier drops */
  lastGroupRatioSnapshot: GroupRatioSnapshotMap | null
  /** Legacy fingerprint of the last acknowledged model changelog payload */
  seenFingerprint: string
  /** Acknowledged individual entry signatures (immune to snapshot diffs vanishing after ack) */
  seenEntrySignatures: string[]
  /** "Remind me tomorrow" date string (toDateString) */
  dismissedUntilDate: string | null
  /** Monotonic counter to explicitly open the broadcast modal from any trigger */
  openModalSignal: number
  /** Latest openModalSignal that the user closed or confirmed (shared across routes) */
  dismissedModalSignal: number
  /** Whether the user manually closed the modal (X / backdrop) for this tab session */
  sessionClosed: boolean
  /** Set when user confirms before /api/pricing finishes loading; flushed on load */
  pendingAcknowledge: boolean
  /** Optional tab requested when opening modal manually */
  requestedTab: 'notice' | 'models' | null

  seedSnapshotIfEmpty: (
    snapshot: ModelSnapshotMap,
    groupRatios?: GroupRatioSnapshotMap
  ) => void
  acknowledgeUpdates: (
    snapshot: ModelSnapshotMap,
    fingerprint: string,
    groupRatios?: GroupRatioSnapshotMap,
    entrySignatures?: string[]
  ) => void
  markPendingAcknowledge: () => void
  dismissForToday: () => void
  isDismissedToday: () => boolean
  requestOpenModal: (tab?: 'notice' | 'models') => void
  closeModal: (options?: { markSessionClosed?: boolean }) => void
}

function mergeSeenSignatures(
  existing: string[],
  incoming?: string[]
): string[] {
  if (!incoming || incoming.length === 0) return existing
  const merged = new Set(existing)
  for (const sig of incoming) {
    if (sig) merged.add(sig)
  }
  const list = [...merged]
  return list.length > MAX_SEEN_SIGNATURES
    ? list.slice(list.length - MAX_SEEN_SIGNATURES)
    : list
}

export const useModelUpdatesStore = create<ModelUpdatesState>()(
  persist(
    (set, get) => ({
      lastSnapshot: null,
      lastGroupRatioSnapshot: null,
      seenFingerprint: '',
      seenEntrySignatures: [],
      dismissedUntilDate: null,
      openModalSignal: 0,
      dismissedModalSignal: 0,
      sessionClosed: false,
      pendingAcknowledge: false,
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

      acknowledgeUpdates: (
        snapshot,
        fingerprint,
        groupRatios,
        entrySignatures
      ) => {
        const cur = get()
        const hasSnapshot = Object.keys(snapshot).length > 0
        const hasRatios = Boolean(
          groupRatios && Object.keys(groupRatios).length > 0
        )
        const legacyParts = cur.seenFingerprint
          ? cur.seenFingerprint.split(';').filter(Boolean)
          : []
        const nextSignatures = mergeSeenSignatures(
          mergeSeenSignatures(cur.seenEntrySignatures, legacyParts),
          entrySignatures
        )
        set({
          lastSnapshot: hasSnapshot ? snapshot : cur.lastSnapshot,
          lastGroupRatioSnapshot: hasRatios
            ? groupRatios
            : cur.lastGroupRatioSnapshot,
          seenFingerprint: fingerprint || cur.seenFingerprint,
          seenEntrySignatures: nextSignatures,
          dismissedUntilDate: null,
          pendingAcknowledge: !hasSnapshot,
        })
      },

      markPendingAcknowledge: () => {
        set({ pendingAcknowledge: true })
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

      closeModal: (options) => {
        set((state) => ({
          dismissedModalSignal: state.openModalSignal,
          sessionClosed: options?.markSessionClosed
            ? true
            : state.sessionClosed,
        }))
      },
    }),
    {
      name: 'model-updates-storage',
      partialize: (state) => ({
        lastSnapshot: state.lastSnapshot,
        lastGroupRatioSnapshot: state.lastGroupRatioSnapshot,
        seenFingerprint: state.seenFingerprint,
        seenEntrySignatures: state.seenEntrySignatures,
        dismissedUntilDate: state.dismissedUntilDate,
      }),
    }
  )
)
