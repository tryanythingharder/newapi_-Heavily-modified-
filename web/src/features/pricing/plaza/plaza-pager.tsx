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
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

export interface PlazaPagerProps {
  page: number
  totalPages: number
  totalItems: number
  pageSize: number
  onPageChange: (page: number) => void
}

/** Page numbers shown around the current page; a negative number marks a gap. */
function visiblePages(page: number, totalPages: number): number[] {
  const pages = new Set([1, totalPages, page - 1, page, page + 1])
  const sorted = [...pages]
    .filter((p) => p >= 1 && p <= totalPages)
    .sort((a, b) => a - b)
  const out: number[] = []
  for (const p of sorted) {
    const last = out.at(-1)
    if (last !== undefined && p - last > 1) out.push(-p)
    out.push(p)
  }
  return out
}

/** Sticker-style pager for the model square's tag grid. */
export function PlazaPager(props: PlazaPagerProps) {
  const { t } = useTranslation()
  const from = (props.page - 1) * props.pageSize + 1
  const to = Math.min(props.totalItems, props.page * props.pageSize)
  const go = (page: number) => {
    props.onPageChange(page)
    document
      .querySelector('[data-plaza-results]')
      ?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }

  return (
    <nav className='pz-pager' aria-label={t('Pagination')}>
      <p className='pz-pager-info'>
        {t('Page {{current}} of {{total}}', {
          current: props.page,
          total: props.totalPages,
        })}
        <span>
          {from}–{to} / {props.totalItems}
        </span>
      </p>
      <div className='pz-pager-btns'>
        <button
          type='button'
          className='pz-stk'
          onClick={() => go(Math.max(1, props.page - 1))}
          disabled={props.page <= 1}
        >
          <ChevronLeft className='size-4' aria-hidden />
          {t('Previous page')}
        </button>
        {visiblePages(props.page, props.totalPages).map((p) =>
          p < 0 ? (
            <span key={p} className='pz-pager-gap' aria-hidden>
              …
            </span>
          ) : (
            <button
              key={p}
              type='button'
              className='pz-stk pz-pager-num'
              aria-current={p === props.page ? 'page' : undefined}
              aria-label={t('Page {{number}}', { number: p })}
              onClick={() => go(p)}
            >
              {p}
            </button>
          )
        )}
        <button
          type='button'
          className='pz-stk'
          onClick={() => go(Math.min(props.totalPages, props.page + 1))}
          disabled={props.page >= props.totalPages}
        >
          {t('Next page')}
          <ChevronRight className='size-4' aria-hidden />
        </button>
      </div>
    </nav>
  )
}
