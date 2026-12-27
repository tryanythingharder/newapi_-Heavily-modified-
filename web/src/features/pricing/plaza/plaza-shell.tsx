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
import '@/components/fridge/fridge-chrome.css'
import '@/components/fridge/fridge-ui.css'
import './plaza.css'
import { useEffect, type CSSProperties, type ReactNode } from 'react'

import { FridgeFooter, FridgeHeader } from '@/components/fridge'
import { SiteBroadcastModal } from '@/components/site-broadcast-modal'
import { useMediaQuery } from '@/hooks/use-media-query'

let mountedPlazaShells = 0

/**
 * Page shell of the v7 Model Plaza: warm cream paper canvas (#F2EFE6) framed
 * by the site-wide sticker FridgeHeader and FridgeFooter so navigation stays
 * unified across the relay redesign.
 */
export function PlazaShell(props: {
  children: ReactNode
  style?: CSSProperties
  unit?: 'M' | 'K'
}) {
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')

  useEffect(() => {
    mountedPlazaShells += 1
    document.body.dataset.fridgeUi = ''
    return () => {
      mountedPlazaShells -= 1
      if (mountedPlazaShells === 0) delete document.body.dataset.fridgeUi
    }
  }, [])

  const classes = [
    'fridge-ui',
    'plaza',
    reducedMotion ? 'is-rm' : '',
    props.unit === 'K' ? 'is-k1' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className={classes} style={props.style}>
      <div className='pz-nav-bar'>
        <FridgeHeader />
      </div>
      <main className='pz-main'>{props.children}</main>
      <div className='pz-foot-bar'>
        <FridgeFooter />
      </div>
      <SiteBroadcastModal />
    </div>
  )
}
