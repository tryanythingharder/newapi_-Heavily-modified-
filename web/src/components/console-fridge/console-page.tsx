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
import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

import './console-fridge.css'
import { useConsoleSkin } from './use-console-skin'

type ConsolePageProps = {
  children: ReactNode
  className?: string
  width?: 'full' | 'narrow'
}

/** Root of a user console page: enables the skin and lays out its blocks. */
export function ConsolePage(props: ConsolePageProps) {
  useConsoleSkin()
  return (
    <div
      className={cn(
        'fxc-page',
        props.width === 'narrow' && 'is-narrow',
        props.className
      )}
    >
      {props.children}
    </div>
  )
}

type ConsoleHeadProps = {
  /** Two-digit stamp, e.g. "07" (decorative). */
  no?: string
  /** Short caps kicker next to the stamp, already translated. */
  kicker?: ReactNode
  title: ReactNode
  sub?: ReactNode
  actions?: ReactNode
}

/** Page head: kicker sticker, big caps title, subline and actions. */
export function ConsoleHead(props: ConsoleHeadProps) {
  return (
    <header className='fxc-head'>
      <div className='fxc-head-main'>
        {(props.no || props.kicker) && (
          <div className='fxc-kicker'>
            {props.no && (
              <span className='fxc-kicker-no' aria-hidden='true'>
                {props.no}
              </span>
            )}
            {props.kicker}
          </div>
        )}
        <h1 className='fxc-title'>{props.title}</h1>
        {props.sub && <div className='fxc-sub'>{props.sub}</div>}
      </div>
      {props.actions && <div className='fxc-actions'>{props.actions}</div>}
    </header>
  )
}
