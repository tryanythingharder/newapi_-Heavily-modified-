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
import '@/features/home/fridge/fridge-chrome.css'
import './plaza.css'
import type { CSSProperties, ReactNode } from 'react'

import { FridgeFooter } from '@/features/home/fridge/components/fridge-footer'
import { FridgeHeader } from '@/features/home/fridge/components/fridge-header'
import { useMediaQuery } from '@/hooks/use-media-query'

/**
 * Page shell of the model square: the homepage's sticker header and footer
 * around a column of fridge doors. Keeps its own light palette in both themes.
 * The fridge chrome rules are scoped under .fridge, so the root carries it.
 */
export function PlazaShell(props: {
  children: ReactNode
  style?: CSSProperties
}) {
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  return (
    <div
      className={reducedMotion ? 'fridge plaza is-rm' : 'fridge plaza'}
      style={props.style}
    >
      <div className='pz-grain' aria-hidden='true' />
      <FridgeHeader />
      <main className='pz-main'>{props.children}</main>
      <FridgeFooter />
    </div>
  )
}
