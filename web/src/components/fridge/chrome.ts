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
import type { CSSProperties } from 'react'

/** Sticker tilt per position, as in the prototype's top bar. */
export const TILTS = [-2, 1.5, -1, 2, 1, -1.5, 1.2, -0.8]

export function tilt(i: number): CSSProperties {
  return {
    '--r': `${TILTS[((i % TILTS.length) + TILTS.length) % TILTS.length]}deg`,
  } as CSSProperties
}

/** Short sticker label for each interface language. */
export const LANG_SHORT: Record<string, string> = {
  zhCN: '简',
  zhTW: '繁',
  en: 'EN',
  fr: 'FR',
  ru: 'RU',
  ja: '日',
  vi: 'VI',
}

/** Splits "免费拿 KEY" so the KEY part can be inked orange; labels without KEY stay whole. */
export function splitKeyLabel(label: string): [string, string] {
  const i = label.lastIndexOf('KEY')
  if (i < 0) return [label, '']
  return [label.slice(0, i), label.slice(i)]
}

/**
 * A nav sticker is active on its own page and on pages nested under it
 * (e.g. 模型广场 on /pricing/$modelId). "/" only matches itself.
 */
export function isNavActive(pathname: string, href: string): boolean {
  if (pathname === href) return true
  if (!href.startsWith('/') || href === '/') return false
  return pathname.startsWith(href.endsWith('/') ? href : `${href}/`)
}
