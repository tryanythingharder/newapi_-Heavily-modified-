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
import { useEffect, useRef, type RefObject } from 'react'

type Gsap = typeof import('gsap').gsap

let gsapPromise: Promise<Gsap> | null = null
function loadGsap(): Promise<Gsap> {
  gsapPromise ??= import('gsap').then((mod) => mod.gsap)
  return gsapPromise
}

/**
 * Light GSAP motion for the model square: magnets drop onto the door once,
 * and each new set of results is dealt onto the board (tags tumble in, ledger
 * rows slide in). Nothing runs when the user prefers reduced motion.
 */
export function usePlazaMotion(
  rootRef: RefObject<HTMLElement | null>,
  resultsKey: string,
  reducedMotion: boolean
) {
  const magnetsDone = useRef(false)

  useEffect(() => {
    const root = rootRef.current
    if (!root || reducedMotion || magnetsDone.current) return
    const magnets = root.querySelectorAll('[data-plaza-magnets] > *')
    if (magnets.length === 0) return
    magnetsDone.current = true
    let alive = true
    loadGsap()
      .then((gsap) => {
        if (!alive) return
        gsap.from(magnets, {
          y: -26,
          scale: 0.6,
          opacity: 0,
          rotation: () => gsap.utils.random(-14, 14),
          duration: 0.55,
          ease: 'back.out(2.2)',
          stagger: 0.035,
          clearProps: 'transform,opacity',
        })
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  })

  useEffect(() => {
    const root = rootRef.current
    if (!root || reducedMotion) return
    let alive = true
    const dealTags = (gsap: Gsap) => {
      const cards = root.querySelectorAll('[data-plaza-card]')
      if (cards.length === 0) return
      gsap.from(cards, {
        y: 22,
        opacity: 0,
        rotation: () => gsap.utils.random(-2.5, 2.5),
        duration: 0.5,
        ease: 'power3.out',
        stagger: { each: 0.025, from: 'start' },
        clearProps: 'transform,opacity',
      })
    }
    // turning a page of the tag grid deals the new page too
    const pageObserver = new MutationObserver(() => {
      loadGsap()
        .then((gsap) => alive && dealTags(gsap))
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
        dealTags(gsap)
        const rows = root.querySelectorAll('.pz-ledger tbody tr')
        if (rows.length) {
          gsap.from(rows, {
            x: -10,
            opacity: 0,
            duration: 0.35,
            ease: 'power2.out',
            stagger: 0.012,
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
