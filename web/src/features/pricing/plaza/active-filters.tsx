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
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

export type ActiveFilter = {
  key: string
  kind: string
  label: string
  onRemove: () => void
}

/** Stickers for every filter in force, each removable, plus clear-all. */
export function ActiveFilters(props: {
  items: ActiveFilter[]
  onClearAll: () => void
}) {
  const { t } = useTranslation()
  if (props.items.length === 0) return null
  return (
    <div className='pz-active' aria-label={t('Filters active')} role='group'>
      {props.items.map((item) => (
        <button
          key={item.key}
          type='button'
          className='pz-active-chip'
          onClick={item.onRemove}
          aria-label={t('Remove filter {{name}}', { name: item.label })}
        >
          <i>{item.kind}</i>
          {item.label}
          <X className='size-3' aria-hidden />
        </button>
      ))}
      <button
        type='button'
        className='pz-active-clear'
        onClick={props.onClearAll}
      >
        {t('Clear all filters')}
      </button>
    </div>
  )
}
