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
import { useTranslation } from 'react-i18next'

import { FILTER_ALL } from '../constants'
import type { PricingModel } from '../types'

export interface GroupRailProps {
  groups: string[]
  groupRatio: Record<string, number>
  usableGroup: Record<string, { desc: string; ratio: number }>
  models: PricingModel[]
  value: string
  onChange: (group: string) => void
}

/**
 * Group filter as a row of paper price tags: each group's ratio in big type,
 * its description and how many models it carries. Choosing a group also
 * switches every price on the page to that group's ratio.
 */
export function GroupRail(props: GroupRailProps) {
  const { t } = useTranslation()
  const counts = new Map<string, number>()
  for (const model of props.models) {
    for (const group of new Set(model.enable_groups ?? [])) {
      counts.set(group, (counts.get(group) ?? 0) + 1)
    }
  }
  const ratios = props.groups.map((g) => props.groupRatio[g] ?? 1)
  const lowest = ratios.length ? Math.min(...ratios) : 1

  return (
    <div className='pz-groups' role='group' aria-label={t('Groups')}>
      <span className='pz-groups-label'>
        {t('Group ratio')}
        <small>{t('Prices follow the group you pick')}</small>
      </span>
      <div className='pz-groups-row'>
        <button
          type='button'
          className='pz-gtag is-best'
          aria-pressed={props.value === FILTER_ALL}
          onClick={() => props.onChange(FILTER_ALL)}
        >
          <span className='pz-gtag-ratio'>★</span>
          <span className='pz-gtag-text'>
            <b>{t('Best price')}</b>
            <small>{t('Lowest ratio per model')}</small>
          </span>
        </button>
        {props.groups.map((group) => {
          const ratio = props.groupRatio[group] ?? 1
          const desc = props.usableGroup[group]?.desc
          return (
            <button
              key={group}
              type='button'
              className='pz-gtag'
              aria-pressed={props.value === group}
              onClick={() => props.onChange(group)}
              data-lowest={ratio === lowest || undefined}
              title={desc ? `${group} · ${desc}` : group}
            >
              <span className='pz-gtag-ratio'>×{+ratio.toFixed(3)}</span>
              <span className='pz-gtag-text'>
                <b>{desc || group}</b>
                <small>
                  {desc && desc !== group ? `${group} · ` : ''}
                  {t('{{count}} models', { count: counts.get(group) ?? 0 })}
                </small>
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
