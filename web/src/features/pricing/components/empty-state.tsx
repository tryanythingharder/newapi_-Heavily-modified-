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

export interface EmptyStateProps {
  searchQuery?: string
  hasActiveFilters: boolean
  onClearFilters: () => void
}

export function EmptyState(props: EmptyStateProps) {
  const { t } = useTranslation()
  const hasSearch = Boolean(props.searchQuery?.trim())

  return (
    <div className='pz-empty'>
      <svg
        width='150'
        height='96'
        viewBox='0 0 150 96'
        fill='none'
        stroke='#0A0A0A'
        strokeWidth='2.5'
        strokeLinejoin='round'
        strokeLinecap='round'
        aria-hidden='true'
      >
        <rect x='8' y='22' width='56' height='52' rx='14' fill='#FF4F1F' />
        <rect x='18' y='32' width='36' height='32' rx='8' fill='#F2EFE6' />
        <path d='M29 40v8M43 40v8' />
        <circle cx='36' cy='56' r='2.5' fill='#0A0A0A' />
        <path d='M64 40h10M64 56h10' strokeWidth='3' />
        <path d='M84 30l6 6M84 66l6-6M96 48h8' stroke='#FF4F1F' />
        <rect x='108' y='20' width='36' height='56' rx='10' fill='#0A0A0A' />
        <circle cx='126' cy='48' r='11' fill='#F2EFE6' />
      </svg>
      <h3>
        {t('No models found')} <em>NO MATCH</em>
      </h3>
      <p>
        {hasSearch
          ? t(
              'No results for "{{query}}". Try adjusting your search or filters.',
              { query: props.searchQuery }
            )
          : t('No models match your current filters.')}
      </p>
      {(props.hasActiveFilters || hasSearch) && (
        <button
          type='button'
          className='pz-stk pz-stk-ink'
          onClick={props.onClearFilters}
        >
          {t('Clear all filters')}
        </button>
      )}
    </div>
  )
}
