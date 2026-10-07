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
import { describe, expect, test, vi } from 'vitest'

import type { TopupInfo } from '../../types'
import type { LiandongShop } from '../liandong-shop-dialog'
import { RechargeFormCard } from '../recharge-form-card'

const info: TopupInfo = {
  enable_online_topup: false,
  enable_stripe_topup: false,
  enable_liandong_shop: true,
  liandong_shop_url: 'https://shop.example/store',
  enable_redemption: true,
  payment_compliance_confirmed: true,
  pay_methods: [],
  min_topup: 1,
  stripe_min_topup: 1,
  amount_options: [2, 10],
  discount: {},
}

function renderCard(
  topupInfo = info,
  liandongShop: LiandongShop | null = null
) {
  const onPaymentMethodSelect = vi.fn()
  const onRedeem = vi.fn()
  const onSelectPreset = vi.fn()
  const view = render(
    <RechargeFormCard
      topupInfo={topupInfo}
      presetAmounts={[{ value: 2 }, { value: 10 }]}
      selectedPreset={2}
      onSelectPreset={onSelectPreset}
      topupAmount={2}
      onTopupAmountChange={vi.fn()}
      paymentAmount={14.6}
      calculating={false}
      onPaymentMethodSelect={onPaymentMethodSelect}
      paymentLoading={null}
      redemptionCode='0123456789abcdef0123456789abcdef'
      onRedemptionCodeChange={vi.fn()}
      onRedeem={onRedeem}
      redeeming={false}
      priceRatio={7.3}
      liandongShop={liandongShop}
    />
  )
  return { ...view, onPaymentMethodSelect, onSelectPreset, onRedeem }
}

describe('manual shop redemption without a payment gateway', () => {
  test('keeps manual redemption without amount or payment selection on a shop-only site', async () => {
    const user = userEvent.setup()
    const { onRedeem, onPaymentMethodSelect } = renderCard(info, {
      url: 'https://shop.example/store',
      name: 'My card shop',
    })
    expect(
      screen.getByText('Enter a code purchased from the shop to add balance.')
    ).toBeInTheDocument()
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument()
    expect(
      screen.queryByText(
        'Online topup is not enabled. Please use redemption code or contact administrator.'
      )
    ).not.toBeInTheDocument()
    expect(screen.queryByText('Payment Method')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Have a Code?')).toHaveValue(
      '0123456789abcdef0123456789abcdef'
    )
    expect(onRedeem).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Redeem' }))
    expect(onRedeem).toHaveBeenCalledOnce()
    expect(onPaymentMethodSelect).not.toHaveBeenCalled()
  })

  test('keeps ordinary gateway presets and excludes stale Liandong methods', async () => {
    const user = userEvent.setup()
    const { onPaymentMethodSelect, onSelectPreset } = renderCard({
      ...info,
      enable_online_topup: true,
      pay_methods: [
        { name: 'Liandong Shop', type: 'liandong' },
        { name: 'Alipay', type: 'alipay' },
      ],
    })
    expect(
      screen.queryByRole('button', { name: 'Liandong Shop' })
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('spinbutton', { name: 'Custom Amount' })
    ).toHaveValue(2)
    await user.click(screen.getByRole('button', { name: /^10 Pay/ }))
    expect(onSelectPreset).toHaveBeenCalledWith({ value: 10 })
    await user.click(screen.getByRole('button', { name: 'Alipay' }))
    expect(onPaymentMethodSelect).toHaveBeenCalledWith({
      name: 'Alipay',
      type: 'alipay',
    })
  })

  test('offers the redemption-code purchase entry in the header without loading the shop first', async () => {
    const user = userEvent.setup()
    renderCard(info, {
      url: 'https://shop.example/store',
      name: 'My card shop',
    })
    expect(
      screen.queryByTitle('Card shop: My card shop')
    ).not.toBeInTheDocument()
    await user.click(
      screen.getByRole('button', { name: 'Buy redemption codes' })
    )
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByTitle('Card shop: My card shop')).toHaveAttribute(
      'src',
      'https://shop.example/store'
    )
  })

  test('hides the redemption-code purchase entry without a configured shop', () => {
    renderCard()
    expect(
      screen.queryByRole('button', { name: 'Buy redemption codes' })
    ).not.toBeInTheDocument()
  })

  test('shows amount tiles that open the shop directly on the mapped product URL', async () => {
    const user = userEvent.setup()
    renderCard(info, {
      url: 'https://shop.example/store',
      name: 'My card shop',
      amountLinks: [
        { amount: 10, url: 'https://shop.example/product/10' },
        { amount: 50, url: 'https://shop.example/product/50' },
      ],
    })
    expect(screen.getByText('Buy a redemption code')).toBeVisible()
    await user.click(
      screen.getByRole('button', { name: 'Buy 50 credit in My card shop' })
    )
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByTitle('Card shop: My card shop')).toHaveAttribute(
      'src',
      'https://shop.example/product/50'
    )
  })

  test('keeps amount tiles out of a shop without mappings and out of gateway sites without a shop', () => {
    renderCard(info, { url: 'https://shop.example/store', name: 'My card shop' })
    expect(screen.queryByText('Buy a redemption code')).not.toBeInTheDocument()

    renderCard(
      { ...info, enable_liandong_shop: false, liandong_shop_url: '' },
      null
    )
    expect(screen.queryByText('Buy a redemption code')).not.toBeInTheDocument()
  })

  test('does not show redemption controls before compliance is confirmed', () => {
    renderCard({
      ...info,
      enable_redemption: false,
      payment_compliance_confirmed: false,
    })
    expect(screen.queryByLabelText('Have a Code?')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Redeem' })
    ).not.toBeInTheDocument()
    expect(
      screen.getByText(
        'Redemption codes are disabled until the administrator confirms compliance terms.'
      )
    ).toBeInTheDocument()
  })
})
