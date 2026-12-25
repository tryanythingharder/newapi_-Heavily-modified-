import { describe, expect, test } from 'vitest'

import { INTERFACE_LANGUAGE_OPTIONS } from '@/i18n/languages'

import { isNavActive, LANG_SHORT, splitKeyLabel, TILTS, tilt } from '../chrome'

describe('fridge header chrome', () => {
  test('the free-key label inks only the trailing KEY', () => {
    expect(splitKeyLabel('免费拿 KEY')).toEqual(['免费拿 ', 'KEY'])
    expect(splitKeyLabel('Get a free KEY')).toEqual(['Get a free ', 'KEY'])
    expect(splitKeyLabel('API 密钥')).toEqual(['API 密钥', ''])
  })

  test('sticker tilt cycles through the prototype angles, never out of range', () => {
    expect(tilt(0)).toEqual({ '--r': `${TILTS[0]}deg` })
    expect(tilt(TILTS.length)).toEqual(tilt(0))
    expect(tilt(-1)).toEqual({ '--r': `${TILTS.at(-1)}deg` })
  })

  test('every interface language has a short sticker label', () => {
    for (const lang of INTERFACE_LANGUAGE_OPTIONS) {
      expect(LANG_SHORT[lang.code]).toBeTruthy()
    }
  })

  test('nav stickers stay active on nested pages', () => {
    expect(isNavActive('/pricing', '/pricing')).toBe(true)
    expect(isNavActive('/pricing/gpt-4o', '/pricing')).toBe(true)
    expect(isNavActive('/pricingx', '/pricing')).toBe(false)
    expect(isNavActive('/pricing', '/')).toBe(false)
    expect(isNavActive('/', '/')).toBe(true)
    expect(isNavActive('/pricing', 'https://example.com')).toBe(false)
  })
})
