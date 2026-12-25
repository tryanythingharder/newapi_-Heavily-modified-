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
import { Search, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

export interface SearchBarProps {
  value: string
  onChange: (value: string) => void
  onClear: () => void
  placeholder?: string
  className?: string
}

function isEditableElement(el: Element | null): boolean {
  if (!el) return false
  const tag = el.tagName
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    (el as HTMLElement).isContentEditable
  )
}

export function SearchBar(props: SearchBarProps) {
  const { t } = useTranslation()
  const inputRef = useRef<HTMLInputElement>(null)
  const valueRef = useRef(props.value)
  const onClearRef = useRef(props.onClear)
  valueRef.current = props.value
  onClearRef.current = props.onClear

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault()
        inputRef.current?.focus()
        inputRef.current?.select()
        return
      }
      if (e.key === '/' && !isEditableElement(document.activeElement)) {
        e.preventDefault()
        inputRef.current?.focus()
        return
      }
      if (e.key === 'Escape' && document.activeElement === inputRef.current) {
        if (valueRef.current) {
          onClearRef.current()
        } else {
          inputRef.current?.blur()
        }
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [])

  return (
    <label className={cn('pz-search', props.className)}>
      <Search className='pz-search-icon' aria-hidden='true' />
      <input
        ref={inputRef}
        type='text'
        placeholder={props.placeholder || t('Search models...')}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        aria-label={t('Search models')}
        autoComplete='off'
        spellCheck={false}
      />
      <span className='pz-search-end'>
        {props.value ? (
          <button
            type='button'
            onClick={(e) => {
              e.preventDefault()
              props.onClear()
            }}
            className='pz-search-clear'
            aria-label={t('Clear search')}
          >
            <X className='size-3.5' aria-hidden='true' />
          </button>
        ) : (
          <>
            <kbd className='pz-kbd'>⌘K</kbd>
            <kbd className='pz-kbd'>/</kbd>
          </>
        )}
      </span>
    </label>
  )
}
