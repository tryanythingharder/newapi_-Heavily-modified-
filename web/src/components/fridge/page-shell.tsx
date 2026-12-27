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
import '@fontsource/archivo-narrow/latin-700.css'
import './fridge-chrome.css'
import './fridge-ui.css'
import { useEffect, type ReactNode } from 'react'

import { SiteBroadcastModal } from '@/components/site-broadcast-modal'
import { cn } from '@/lib/utils'

import { FridgeFooter } from './fridge-footer'
import { FridgeHeader } from './fridge-header'

type PageShellProps = {
  children: ReactNode
  /** The sticker top bar (default on). */
  header?: boolean
  /** The cream-on-floor footer (default on). */
  footer?: boolean
  /** Film grain over the page (default on). */
  grain?: boolean
  /** Auto-show platform notice & model updates modal (default on). */
  broadcast?: boolean
  className?: string
}

let mountedShells = 0

/**
 * Marks <body> while any fridge page is mounted, so portaled toasts pick up
 * the sticker skin (see fridge-ui.css) and drop it again on the way out.
 */
function useFridgeToastSkin() {
  useEffect(() => {
    mountedShells += 1
    document.body.dataset.fridgeUi = ''
    return () => {
      mountedShells -= 1
      if (mountedShells === 0) delete document.body.dataset.fridgeUi
    }
  }, [])
}

/**
 * A full page in the fridge-magnet language: dark floor, film grain, the
 * sticker header and footer, and a main area that usually holds a <Door>.
 */
export function PageShell(props: PageShellProps) {
  useFridgeToastSkin()
  return (
    <div className={cn('fridge-ui fz-shell', props.className)}>
      {props.grain !== false && <div className='fz-grain' aria-hidden='true' />}
      {props.header !== false && (
        <FridgeHeader showModelUpdates={props.broadcast !== false} />
      )}
      <main className='fz-shell-main'>{props.children}</main>
      {props.footer !== false && <FridgeFooter />}
      {props.broadcast !== false && <SiteBroadcastModal />}
    </div>
  )
}
