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
import { useEffect, type RefObject } from 'react'

type Gsap = typeof import('gsap').gsap

let gsapPromise: Promise<Gsap> | null = null
function loadGsap(): Promise<Gsap> {
  gsapPromise ??= import('gsap').then((mod) => mod.gsap)
  return gsapPromise
}

/**
 * Light GSAP motion for the v7 Model Plaza: each new set of results gently
 * deals onto the paper canvas. Nothing runs under reduced motion.
 */
export function usePlazaMotion(
  rootRef: RefObject<HTMLElement | null>,
  resultsKey: string,
  reducedMotion: boolean
) {
  useEffect(() => {
    const root = rootRef.current
    if (!root || reducedMotion) return
    let alive = true
    const dealCards = (gsap: Gsap) => {
      const cards = root.querySelectorAll('[data-plaza-card]')
      if (cards.length === 0) return
      gsap.from(cards, {
        y: 20,
        opacity: 0,
        rotation: () => gsap.utils.random(-2, 2),
        duration: 0.45,
        ease: 'power3.out',
        stagger: { each: 0.02, from: 'start' },
        clearProps: 'transform,opacity',
      })
    }
    const pageObserver = new MutationObserver(() => {
      loadGsap()
        .then((gsap) => alive && dealCards(gsap))
        .catch(() => {})
    })
    pageObserver.observe(root, {
      subtree: true,
      attributes: true,
      attributeFilter: ['data-page'],
    })
    loadGsap()
      .then((gsap) => {
        if (!alive) return
        dealCards(gsap)
        const rows = root.querySelectorAll('.pz-ledger tbody tr')
        if (rows.length) {
          gsap.from(rows, {
            x: -8,
            opacity: 0,
            duration: 0.3,
            ease: 'power2.out',
            stagger: 0.01,
            clearProps: 'transform,opacity',
          })
        }
      })
      .catch(() => {})
    return () => {
      alive = false
      pageObserver.disconnect()
    }
  }, [rootRef, resultsKey, reducedMotion])
}
