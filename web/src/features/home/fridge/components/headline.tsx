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
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { normalizeInterfaceLanguage } from '@/i18n/languages'

import latin from '../assets/headlines.latin.json'

/**
 * Display headlines. Chinese locales draw the approved lettering as static
 * vector paths (generated from the prototype's glyph script, no web font is
 * shipped); other locales fall back to large text in the page palette.
 */
type GlyphPath = { d: string; c: string | null; sw: number }
type GlyphSet = { vb: string; p: GlyphPath[] }
export type HeadlineKey = 'hero' | 'hook' | 'rr1' | 'rr2' | 'charge'
type HeadlineSet = Record<HeadlineKey, GlyphSet>

const COLORS: Record<string, string> = {
  acc: 'var(--dacc)',
  orange: 'var(--orange)',
}
const cache = new Map<string, HeadlineSet>()

function GlyphSvg(props: { set: GlyphSet; label?: string }) {
  const [, , w, h] = props.set.vb.split(' ')
  return (
    <svg
      className='hl'
      viewBox={props.set.vb}
      style={{ aspectRatio: `${w} / ${h}` }}
      fill='currentColor'
      role={props.label ? 'img' : undefined}
      aria-label={props.label}
      aria-hidden={props.label ? undefined : true}
    >
      {props.set.p.map((p) => {
        const color = p.c ? COLORS[p.c] : undefined
        return (
          <path
            key={p.d}
            d={p.d}
            style={{
              fill: color,
              stroke: p.sw ? (color ?? 'currentColor') : undefined,
              strokeWidth: p.sw || undefined,
              strokeLinejoin: 'round',
            }}
          />
        )
      })}
    </svg>
  )
}

export function LatinLine(props: { k: 'lat1' | 'lat2' }) {
  return <GlyphSvg set={(latin as Record<string, GlyphSet>)[props.k]} />
}

export function Headline(props: { k: HeadlineKey; text: string }) {
  const { i18n } = useTranslation()
  const lang = normalizeInterfaceLanguage(i18n.resolvedLanguage || i18n.language)
  const glyphLang = lang === 'zhCN' || lang === 'zhTW' ? lang : null
  const [sets, setSets] = useState<HeadlineSet | null>(() =>
    glyphLang ? (cache.get(glyphLang) ?? null) : null
  )

  useEffect(() => {
    if (!glyphLang) return
    const cached = cache.get(glyphLang)
    if (cached) {
      setSets(cached)
      return
    }
    let alive = true
    const load =
      glyphLang === 'zhTW'
        ? import('../assets/headlines.zh-TW.json')
        : import('../assets/headlines.zh.json')
    load
      .then((mod) => {
        const data = (mod.default ?? mod) as HeadlineSet
        cache.set(glyphLang, data)
        if (alive) setSets(data)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [glyphLang])

  if (glyphLang && sets) return <GlyphSvg set={sets[props.k]} label={props.text} />
  return (
    <span className={glyphLang ? 'hl-text is-pending' : 'hl-text'}>
      {props.text}
    </span>
  )
}
