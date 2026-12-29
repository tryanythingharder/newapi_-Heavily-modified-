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
import { ChevronDown, ChevronUp } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { formatGroupDisplayLabel } from '@/features/home/fridge/provider-data'

import { FILTER_ALL } from '../constants'
import type { PricingModel } from '../types'
import { formatMultiplier } from './vendor-palette'

export interface GroupRailProps {
  groups: string[]
  groupRatio: Record<string, number>
  usableGroup: Record<string, { desc: string; ratio: number }>
  models: PricingModel[]
  /** Models matching all non-group filters, for accurate per-group counts. */
  scopedModels?: PricingModel[]
  value: string
  onChange: (group: string) => void
}

const MAX_INLINE_GROUPS = 6

/**
 * Horizontal group-ratio segmented rail matching the v7 prototype:
 * "★ Best price" (auto-pick lowest ratio) followed by each group's ratio &
 * model count. Switching groups recalculates every card & row immediately.
 */
export function GroupRail(props: GroupRailProps) {
  const { t } = useTranslation()
  const [expanded, setExpanded] = useState(false)
  const sourceModels = props.scopedModels ?? props.models

  const { counts, sortedGroups } = useMemo(() => {
    const map = new Map<string, number>()
    for (const model of sourceModels) {
      for (const group of new Set(model.enable_groups ?? [])) {
        map.set(group, (map.get(group) ?? 0) + 1)
      }
    }
    // Keep groups with models first, preserving config order inside ties.
    const sorted = [...props.groups].sort((a, b) => {
      const ca = map.get(a) ?? 0
      const cb = map.get(b) ?? 0
      if ((ca === 0) !== (cb === 0)) return ca === 0 ? 1 : -1
      return 0
    })
    return { counts: map, sortedGroups: sorted }
  }, [sourceModels, props.groups])

  const hasOverflow = sortedGroups.length > MAX_INLINE_GROUPS
  const visibleGroups = useMemo(() => {
    if (expanded || !hasOverflow) return sortedGroups
    const head = sortedGroups.slice(0, MAX_INLINE_GROUPS)
    if (
      props.value !== FILTER_ALL &&
      !head.includes(props.value) &&
      sortedGroups.includes(props.value)
    ) {
      return [...head.slice(0, MAX_INLINE_GROUPS - 1), props.value]
    }
    return head
  }, [expanded, hasOverflow, sortedGroups, props.value])

  const overflowCount = Math.max(0, sortedGroups.length - visibleGroups.length)

  return (
    <div className='pz-ctlb' role='group' aria-label={t('Groups')}>
      <span className='pz-ctl-l pz-group-lab'>{t('Group ratio')}</span>
      <div className={expanded ? 'pz-gseg is-wrap' : 'pz-gseg'}>
        <button
          type='button'
          className='pz-gbtn is-best'
          aria-pressed={props.value === FILTER_ALL}
          onClick={() => props.onChange(FILTER_ALL)}
          title={t('Lowest ratio per model')}
        >
          <span className='pz-gn'>★ {t('Best price')}</span>
          <span className='pz-gr'>
            {t('Auto-pick')} ·{' '}
            <span>{t('{{count}} models', { count: sourceModels.length })}</span>
          </span>
        </button>

        {visibleGroups.map((group) => {
          const ratio = props.groupRatio[group] ?? 1
          const rawDesc = props.usableGroup[group]?.desc?.trim()
          const label = formatGroupDisplayLabel(group, rawDesc)
          const count = counts.get(group) ?? 0
          const dotColor = ratio <= 1 ? 'var(--pz-ok)' : 'var(--pz-warn)'
          const titleText =
            rawDesc && rawDesc !== label
              ? `${group} (${rawDesc}) · ${formatMultiplier(ratio)} · ${t('{{count}} models', { count })}`
              : `${label} (${group}) · ${formatMultiplier(ratio)} · ${t('{{count}} models', { count })}`
          return (
            <button
              key={group}
              type='button'
              className={count === 0 ? 'pz-gbtn is-zero' : 'pz-gbtn'}
              aria-pressed={props.value === group}
              onClick={() => props.onChange(group)}
              title={titleText}
            >
              <span className='pz-gn'>
                <span
                  className='pz-sd'
                  style={{ background: dotColor }}
                  aria-hidden='true'
                />
                <span className='pz-gn-txt'>{label}</span>
              </span>
              <span className='pz-gr'>
                <b>{formatMultiplier(ratio)}</b> ·{' '}
                <span>{t('{{count}} models', { count })}</span>
              </span>
            </button>
          )
        })}
      </div>

      {hasOverflow && (
        <button
          type='button'
          className={expanded ? 'pz-more-groups is-open' : 'pz-more-groups'}
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
        >
          <span className='pz-more-top'>
            <span>
              {expanded ? t('Collapse groups') : t('Expand all groups')}
            </span>
            {expanded ? (
              <ChevronUp className='pz-more-ico' aria-hidden='true' />
            ) : (
              <ChevronDown className='pz-more-ico' aria-hidden='true' />
            )}
          </span>
          <span className='pz-more-meta'>
            {expanded ? (
              <span>
                {t('All {{count}} shown', { count: sortedGroups.length })}
              </span>
            ) : (
              <>
                <b className='pz-more-cnt'>+{overflowCount}</b>
                <span>
                  {t('{{count}} total', { count: sortedGroups.length })}
                </span>
              </>
            )}
          </span>
        </button>
      )}
    </div>
  )
}
