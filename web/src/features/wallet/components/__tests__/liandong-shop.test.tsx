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

import { LiandongShopDialog, type LiandongShop } from '../liandong-shop-dialog'

const shop: LiandongShop = {
  url: 'https://shop.example/store?category=all',
  name: 'My card shop',
}

describe('embedded card shop dialog', () => {
  test('renders the sandboxed shop only while open and unloads it on close', async () => {
    const user = userEvent.setup()
    const { rerender } = render(
      <LiandongShopDialog shop={shop} open={false} onOpenChange={() => {}} />
    )
    expect(
      screen.queryByTitle('Card shop: My card shop')
    ).not.toBeInTheDocument()
    rerender(<LiandongShopDialog shop={shop} open onOpenChange={() => {}} />)
    const frame = screen.getByTitle('Card shop: My card shop')
    expect(frame).toHaveAttribute('src', shop.url)
    expect(frame).toHaveClass('w-full', 'h-[75vh]')
    expect(frame).toHaveAttribute('referrerpolicy', 'no-referrer')
    expect(frame).toHaveAttribute(
      'sandbox',
      'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox'
    )
    expect(frame.getAttribute('sandbox')).toContain('allow-same-origin')
    expect(frame.getAttribute('sandbox')).not.toContain('allow-top-navigation')
    expect(frame).toHaveAttribute('loading', 'lazy')
    await user.click(screen.getByRole('button', { name: 'Close' }))
    rerender(
      <LiandongShopDialog shop={shop} open={false} onOpenChange={() => {}} />
    )
    expect(
      screen.queryByTitle('Card shop: My card shop')
    ).not.toBeInTheDocument()
  })

  test('keeps the external fallback in the dialog footer', () => {
    render(<LiandongShopDialog shop={shop} open onOpenChange={() => {}} />)
    const fallback = screen.getByRole('link', { name: 'Open shop in new tab' })
    expect(fallback).toHaveAttribute('href', shop.url)
    expect(fallback).toHaveAttribute('target', '_blank')
    expect(fallback).toHaveAttribute('rel', 'noopener noreferrer')
    expect(screen.getByText(/If the shop cannot be displayed/)).toBeVisible()
  })

  test('renders nothing without a configured shop', () => {
    render(<LiandongShopDialog shop={null} open onOpenChange={() => {}} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })
})

describe('card shop URL safety', () => {
  test('preserves the fixed public URL without adding user or amount parameters', () => {
    expect(getLiandongShopUrl(`  ${shop.url}  `)).toBe(shop.url)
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
