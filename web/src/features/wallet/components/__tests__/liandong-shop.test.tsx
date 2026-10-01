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
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, test } from 'vitest'

import { getLiandongShopUrl } from '@/lib/liandong-shop'

import type { TopupInfo } from '../../types'
import { LiandongShopCard } from '../liandong-shop-card'

const info: TopupInfo = {
  enable_online_topup: false,
  enable_stripe_topup: false,
  enable_liandong_shop: true,
  enable_redemption: true,
  payment_compliance_confirmed: true,
  liandong_shop_url: 'https://shop.example/store?category=all',
  liandong_display_name: 'My card shop',
  pay_methods: [],
  min_topup: 1,
  stripe_min_topup: 1,
  amount_options: [],
  discount: {},
}

describe('embedded card shop', () => {
  test('shows a compact card and loads the shop only inside the browse dialog', async () => {
    const user = userEvent.setup()
    const { rerender } = render(<LiandongShopCard topupInfo={info} />)
    expect(
      screen.queryByTitle('Card shop: My card shop')
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Browse the card shop' })
    ).toHaveClass('h-10', 'text-base')
    await user.click(
      screen.getByRole('button', { name: 'Browse the card shop' })
    )
    const frame = screen.getByTitle('Card shop: My card shop')
    expect(frame).toHaveAttribute('src', info.liandong_shop_url)
    expect(frame).toHaveClass('w-full', 'h-[75vh]')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument()
    rerender(
      <LiandongShopCard
        topupInfo={{
          ...info,
          min_topup: 100,
          amount_options: [10, 500],
          discount: { 10: 0.5 },
        }}
      />
    )
    expect(screen.getByTitle('Card shop: My card shop')).toHaveAttribute(
      'src',
      info.liandong_shop_url
    )
  })

  test('uses a sandboxed frame without top navigation and strips the referrer', async () => {
    const user = userEvent.setup()
    render(<LiandongShopCard topupInfo={info} />)
    await user.click(
      screen.getByRole('button', { name: 'Browse the card shop' })
    )
    const frame = screen.getByTitle('Card shop: My card shop')
    expect(frame).toHaveAttribute('referrerpolicy', 'no-referrer')
    expect(frame).toHaveAttribute(
      'sandbox',
      'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox'
    )
    expect(frame.getAttribute('sandbox')).toContain('allow-same-origin')
    expect(frame.getAttribute('sandbox')).not.toContain('allow-top-navigation')
    expect(frame).toHaveAttribute('loading', 'lazy')
  })

  test('unloads the embedded shop when the dialog is closed', async () => {
    const user = userEvent.setup()
    render(<LiandongShopCard topupInfo={info} />)
    await user.click(
      screen.getByRole('button', { name: 'Browse the card shop' })
    )
    expect(screen.getByTitle('Card shop: My card shop')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(
      screen.queryByTitle('Card shop: My card shop')
    ).not.toBeInTheDocument()
  })

  test('keeps a keyboard-accessible external fallback beside the browse action', async () => {
    const user = userEvent.setup()
    render(<LiandongShopCard topupInfo={info} />)
    const fallback = screen.getByRole('link', { name: 'Open shop in new tab' })
    expect(fallback).toHaveAttribute('href', info.liandong_shop_url)
    expect(fallback).toHaveAttribute('target', '_blank')
    expect(fallback).toHaveAttribute('rel', 'noopener noreferrer')
    await user.tab()
    expect(fallback).toHaveFocus()
    await user.tab()
    expect(
      screen.getByRole('button', { name: 'Browse the card shop' })
    ).toHaveFocus()
    expect(screen.getByText(/If the shop cannot be displayed/)).toBeVisible()
  })

  test.each([
    { name: 'not loaded', config: null },
    { name: 'disabled', config: { ...info, enable_liandong_shop: false } },
    { name: 'not configured', config: { ...info, liandong_shop_url: '' } },
    {
      name: 'noncompliant',
      config: { ...info, payment_compliance_confirmed: false },
    },
    {
      name: 'redemption unavailable',
      config: { ...info, enable_redemption: false },
    },
    {
      name: 'unsafe URL',
      config: { ...info, liandong_shop_url: 'javascript:alert(1)' },
    },
    {
      name: 'order checkout URL',
      config: {
        ...info,
        liandong_shop_url:
          'https://excashier.alipay.com/standard/auth.htm?payOrderId=old',
      },
    },
  ])('does not load the shop when $name', ({ config }) => {
    render(<LiandongShopCard topupInfo={config} />)
    expect(
      screen.queryByTitle('Card shop: My card shop')
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Browse the card shop' })
    ).not.toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  test('uses the default name for a blank title and lets long titles wrap', async () => {
    const user = userEvent.setup()
    const { rerender } = render(
      <LiandongShopCard topupInfo={{ ...info, liandong_display_name: '  ' }} />
    )
    await user.click(
      screen.getByRole('button', { name: 'Browse the card shop' })
    )
    expect(screen.getByTitle('Card shop: Liandong Shop')).toBeInTheDocument()
    const name = 'My personal card shop with a long storefront name'
    rerender(
      <LiandongShopCard topupInfo={{ ...info, liandong_display_name: name }} />
    )
    expect(
      screen.getByText(name, { selector: '[data-slot="card-title"]' })
    ).toHaveClass('break-words')
  })
})

describe('card shop URL safety', () => {
  test('preserves the fixed public URL without adding user or amount parameters', () => {
    expect(getLiandongShopUrl(`  ${info.liandong_shop_url}  `)).toBe(
      info.liandong_shop_url
    )
    expect(getLiandongShopUrl('http://shop.example/store')).toBe(
      'http://shop.example/store'
    )
  })

  test.each([
    '',
    null,
    undefined,
    '//shop.example',
    '/store',
    'javascript:alert(1)',
    'https:///shop.example',
    'https://@shop.example',
    'https://user:pass@shop.example',
    'https://shop.example/\nstore',
    'https://shop.example/store\n',
    'https://shop.example/a b',
    'https://shop.example/\\path',
    'https://shop.example/%0a',
    'https://shop.example/%ZZ',
    'https://shop.example/?PAYORDERID=stale',
    'https://shop.example/?pay%4FrderId=stale',
  ])('rejects an unsafe or order-specific destination: %s', (value) => {
    expect(getLiandongShopUrl(value)).toBeNull()
  })
})
