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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18next from 'i18next'
import { useState, type ComponentProps } from 'react'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { SettingsPageProvider } from '../../components/settings-page-context'
import { getOptionValue } from '../../hooks/use-system-options'
import { createLiandongSettingsSchema } from '../../lib/liandong-settings'
import { PaymentSettingsSection } from '../payment-settings-section'

const defaults: ComponentProps<typeof PaymentSettingsSection> = {
  defaultValues: {
    PayAddress: '',
    EpayId: '',
    EpayKey: '',
    EpaySignType: 'MD5',
    EpayMerchantPrivateKey: '',
    EpayPlatformPublicKey: '',
    Price: 7.3,
    MinTopUp: 1,
    CustomCallbackAddress: '',
    PayMethods: '[]',
    AmountOptions: '[10,20]',
    AmountDiscount: '{}',
    StripeApiSecret: '',
    StripeWebhookSecret: '',
    StripePriceId: '',
    StripeUnitPrice: 8,
    StripeMinTopUp: 1,
    StripePromotionCodesEnabled: false,
    CreemApiKey: '',
    CreemWebhookSecret: '',
    CreemTestMode: false,
    CreemProducts: '[]',
  },
  waffoDefaultValues: {
    WaffoEnabled: false,
    WaffoApiKey: '',
    WaffoPrivateKey: '',
    WaffoPublicCert: '',
    WaffoSandboxPublicCert: '',
    WaffoSandboxApiKey: '',
    WaffoSandboxPrivateKey: '',
    WaffoSandbox: false,
    WaffoMerchantId: '',
    WaffoCurrency: 'USD',
    WaffoUnitPrice: 1,
    WaffoMinTopUp: 1,
    WaffoNotifyUrl: '',
    WaffoReturnUrl: '',
    WaffoPayMethods: '[]',
  },
  waffoPancakeDefaultValues: {
    WaffoPancakeMerchantID: '',
    WaffoPancakePrivateKey: '',
    WaffoPancakeReturnURL: '',
  },
  liandongDefaultValues: {
    LiandongEnabled: false,
    LiandongDisplayName: '链动小铺',
    LiandongShopUrl: '',
    LiandongAmountLinks: '[]',
  },
  complianceDefaults: {
    confirmed: true,
    termsVersion: 'v1',
    confirmedAt: 0,
    confirmedBy: 1,
  },
}

let queryClient: QueryClient

function Fixture(props: Partial<typeof defaults>) {
  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  const [statusContainer, setStatusContainer] =
    useState<HTMLSpanElement | null>(null)
  return (
    <QueryClientProvider client={queryClient}>
      <div ref={setContainer} />
      <span ref={setStatusContainer} />
      <SettingsPageProvider
        actionsContainer={container}
        titleStatusContainer={statusContainer}
      >
        <PaymentSettingsSection {...defaults} {...props} />
      </SettingsPageProvider>
    </QueryClientProvider>
  )
}

beforeEach(() => {
  queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  })
  vi.spyOn(api, 'put').mockResolvedValue({ data: { success: true } })
  vi.spyOn(api, 'get').mockResolvedValue({ data: { success: true, data: {} } })
})

afterEach(() => queryClient.clear())

describe('Liandong shop settings in the shared payment form', () => {
  it('shows the enabled, name and shop URL fields plus the empty amount tiles editor with manual redemption guidance', async () => {
    const user = userEvent.setup()
    render(<Fixture />)
    await user.click(screen.getByRole('tab', { name: 'Liandong Shop' }))
    const panel = within(
      screen.getByRole('tabpanel', { name: 'Liandong Shop' })
    )

    expect(panel.getAllByRole('textbox')).toHaveLength(2)
    expect(panel.getByRole('textbox', { name: 'Display name' })).toHaveValue(
      '链动小铺'
    )
    expect(panel.getByRole('textbox', { name: 'Shop URL' })).toHaveValue('')
    expect(
      panel.getByRole('switch', { name: 'Enable Liandong Shop' })
    ).not.toBeChecked()
    expect(panel.queryByRole('spinbutton')).not.toBeInTheDocument()
    expect(
      panel.getByText(
        'No amount tiles yet. Add one for each fixed product in your shop.'
      )
    ).toBeVisible()
    expect(panel.getByRole('button', { name: 'Add amount link' })).toBeEnabled()
    expect(
      panel.getByText(
        'Embed your redemption-code shop in the wallet. Users choose products and amounts in the shop.'
      )
    ).toBeVisible()
    expect(
      panel.getByText(
        'This embedded shop does not use payment callbacks or automatic credit. Credit is added only after successful manual redemption.'
      )
    ).toBeVisible()
    expect(
      panel.getByText(
        'The provider or browser may block iframe embedding. Users can open the same shop link in a new tab instead.'
      )
    ).toBeVisible()
    expect(
      panel.getByRole('textbox', { name: 'Shop URL' })
    ).toHaveAccessibleDescription(
      'Use a fixed, reusable shop home URL, not a cashier link for a single order or a URL containing payOrderId.'
    )
    expect(screen.getAllByRole('form')).toHaveLength(1)
    expect(
      screen.getByRole('button', { name: 'Save all settings' })
    ).toBeEnabled()
  })

  it('saves retained Liandong edits together with another tab through Save all settings', async () => {
    const user = userEvent.setup()
    render(<Fixture />)
    await user.click(screen.getByRole('tab', { name: 'Liandong Shop' }))
    const displayName = screen.getByRole('textbox', { name: 'Display name' })
    await user.clear(displayName)
    await user.type(displayName, 'My code store')
    await user.click(screen.getByRole('tab', { name: 'Epay' }))
    await user.type(
      screen.getByRole('textbox', { name: 'Epay merchant ID' }),
      'merchant-1'
    )
    await user.click(screen.getByRole('tab', { name: 'Liandong Shop' }))
    expect(screen.getByRole('textbox', { name: 'Display name' })).toHaveValue(
      'My code store'
    )
    expect(api.put).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Save all settings' }))

    await waitFor(() => expect(api.put).toHaveBeenCalledTimes(2))
    expect(api.put).toHaveBeenCalledWith('/api/option/', {
      key: 'LiandongDisplayName',
      value: 'My code store',
    })
    expect(api.put).toHaveBeenCalledWith('/api/option/', {
      key: 'EpayId',
      value: 'merchant-1',
    })
  })

  it('saves the trimmed fixed shop URL before enabling and avoids resaving unchanged settings', async () => {
    const user = userEvent.setup()
    render(<Fixture />)
    await user.click(screen.getByRole('tab', { name: 'Liandong Shop' }))
    await user.clear(screen.getByRole('textbox', { name: 'Display name' }))
    await user.type(
      screen.getByRole('textbox', { name: 'Display name' }),
      ' New store '
    )
    await user.type(
      screen.getByRole('textbox', { name: 'Shop URL' }),
      ' https://shop.example.com/?next=a%2Fb#shop '
    )
    await user.click(
      screen.getByRole('switch', { name: 'Enable Liandong Shop' })
    )
    await user.click(screen.getByRole('button', { name: 'Save all settings' }))

    await waitFor(() =>
      expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument()
    )
    expect(api.put).toHaveBeenCalledTimes(3)
    expect(api.put).toHaveBeenNthCalledWith(1, '/api/option/', {
      key: 'LiandongDisplayName',
      value: 'New store',
    })
    expect(api.put).toHaveBeenNthCalledWith(2, '/api/option/', {
      key: 'LiandongShopUrl',
      value: 'https://shop.example.com/?next=a%2Fb#shop',
    })
    expect(api.put).toHaveBeenLastCalledWith('/api/option/', {
      key: 'LiandongEnabled',
      value: true,
    })
    expect(screen.getByRole('textbox', { name: 'Shop URL' })).toHaveValue(
      'https://shop.example.com/?next=a%2Fb#shop'
    )
    await user.click(screen.getByRole('button', { name: 'Save all settings' }))
    expect(api.put).toHaveBeenCalledTimes(3)
  })

  it('disables the shop before clearing its saved URL', async () => {
    const user = userEvent.setup()
    render(
      <Fixture
        liandongDefaultValues={{
          ...defaults.liandongDefaultValues,
          LiandongEnabled: true,
          LiandongShopUrl: 'https://shop.example.com',
        }}
      />
    )
    await user.click(screen.getByRole('tab', { name: 'Liandong Shop' }))
    await user.clear(screen.getByRole('textbox', { name: 'Shop URL' }))
    await user.click(
      screen.getByRole('switch', { name: 'Enable Liandong Shop' })
    )
    await user.click(screen.getByRole('button', { name: 'Save all settings' }))

    await waitFor(() => expect(api.put).toHaveBeenCalledTimes(2))
    expect(api.put).toHaveBeenNthCalledWith(1, '/api/option/', {
      key: 'LiandongEnabled',
      value: false,
    })
    expect(api.put).toHaveBeenNthCalledWith(2, '/api/option/', {
      key: 'LiandongShopUrl',
      value: '',
    })
  })

  it('retains a blank enabled URL across tabs and focuses its error instead of saving other drafts', async () => {
    const user = userEvent.setup()
    render(
      <Fixture
        liandongDefaultValues={{
          ...defaults.liandongDefaultValues,
          LiandongEnabled: true,
          LiandongShopUrl: 'https://shop.example.com',
        }}
      />
    )
    await user.click(screen.getByRole('tab', { name: 'Liandong Shop' }))
    await user.clear(screen.getByRole('textbox', { name: 'Shop URL' }))
    await user.click(screen.getByRole('tab', { name: 'Epay' }))
    await user.type(
      screen.getByRole('textbox', { name: 'Epay merchant ID' }),
      'merchant-2'
    )
    await user.click(screen.getByRole('button', { name: 'Save all settings' }))

    const url = await screen.findByRole('textbox', { name: 'Shop URL' })
    expect(url).toHaveValue('')
    expect(url).toHaveAttribute('aria-invalid', 'true')
    expect(url).toHaveAccessibleDescription(
      expect.stringContaining('Enter a shop URL before enabling Liandong Shop.')
    )
    await waitFor(() => expect(url).toHaveFocus())
    expect(screen.getByRole('tab', { name: 'Liandong Shop' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
    expect(api.put).not.toHaveBeenCalled()
    await user.click(screen.getByRole('tab', { name: 'Epay' }))
    expect(
      screen.getByRole('textbox', { name: 'Epay merchant ID' })
    ).toHaveValue('merchant-2')
  })

  it('blocks a nonempty cashier URL while disabled and saves only after the draft is repaired', async () => {
    const user = userEvent.setup()
    render(<Fixture />)
    await user.click(screen.getByRole('tab', { name: 'Liandong Shop' }))
    await user.type(
      screen.getByRole('textbox', { name: 'Shop URL' }),
      'https://shop.example.com/?PayOrderId=one-order'
    )
    await user.click(screen.getByRole('tab', { name: 'General' }))
    await user.click(screen.getByRole('button', { name: 'Save all settings' }))

    const url = await screen.findByRole('textbox', { name: 'Shop URL' })
    expect(url).toHaveValue('https://shop.example.com/?PayOrderId=one-order')
    expect(url).toHaveAttribute('aria-invalid', 'true')
    await waitFor(() => expect(url).toHaveFocus())
    expect(api.put).not.toHaveBeenCalled()
    await user.clear(url)
    await user.type(url, 'https://shop.example.com')
    await user.click(screen.getByRole('button', { name: 'Save all settings' }))
    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith('/api/option/', {
        key: 'LiandongShopUrl',
        value: 'https://shop.example.com',
      })
    )
  })

  it('keeps an invalid URL draft during option refresh while accepting an untouched display name', async () => {
    const user = userEvent.setup()
    const view = render(<Fixture />)
    await user.click(screen.getByRole('tab', { name: 'Liandong Shop' }))
    await user.type(
      screen.getByRole('textbox', { name: 'Shop URL' }),
      'https://shop.example.com/?payOrderId=draft'
    )
    view.rerender(
      <Fixture
        liandongDefaultValues={{
          ...defaults.liandongDefaultValues,
          LiandongDisplayName: 'Remote store',
          LiandongShopUrl: 'https://shop.example.com/updated',
        }}
      />
    )

    expect(screen.getByRole('textbox', { name: 'Display name' })).toHaveValue(
      'Remote store'
    )
    expect(screen.getByRole('textbox', { name: 'Shop URL' })).toHaveValue(
      'https://shop.example.com/?payOrderId=draft'
    )
    expect(screen.getByRole('textbox', { name: 'Shop URL' })).toHaveAttribute(
      'aria-invalid',
      'true'
    )
    expect(screen.getByText('Unsaved changes')).toBeVisible()
    expect(api.put).not.toHaveBeenCalled()
  })

  it('stops a partially failed batch before enabling and retains drafts for retry after refetch', async () => {
    const user = userEvent.setup()
    const successToast = vi.spyOn(toast, 'success')
    const errorToast = vi.spyOn(toast, 'error')
    vi.mocked(api.put)
      .mockResolvedValueOnce({ data: { success: true } })
      .mockResolvedValueOnce({
        data: { success: false, message: 'Store URL rejected' },
      })
    const view = render(<Fixture />)
    await user.click(screen.getByRole('tab', { name: 'Liandong Shop' }))
    await user.clear(screen.getByRole('textbox', { name: 'Display name' }))
    await user.type(
      screen.getByRole('textbox', { name: 'Display name' }),
      'Retry store'
    )
    await user.type(
      screen.getByRole('textbox', { name: 'Shop URL' }),
      'https://shop.example.com'
    )
    await user.click(
      screen.getByRole('switch', { name: 'Enable Liandong Shop' })
    )
    await user.click(screen.getByRole('button', { name: 'Save all settings' }))
    await waitFor(() => expect(errorToast).toHaveBeenCalled())
    expect(successToast).not.toHaveBeenCalled()
    expect(api.put).toHaveBeenCalledTimes(2)
    expect(api.put).not.toHaveBeenCalledWith('/api/option/', {
      key: 'LiandongEnabled',
      value: true,
    })

    view.rerender(
      <Fixture
        liandongDefaultValues={{
          ...defaults.liandongDefaultValues,
          LiandongDisplayName: 'Retry store',
        }}
      />
    )
    expect(screen.getByRole('textbox', { name: 'Shop URL' })).toHaveValue(
      'https://shop.example.com'
    )
    expect(
      screen.getByRole('switch', { name: 'Enable Liandong Shop' })
    ).toBeChecked()
    expect(screen.getByText('Unsaved changes')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Save all settings' }))
    await waitFor(() =>
      expect(successToast).toHaveBeenCalledWith('Settings updated successfully')
    )
    expect(api.put).toHaveBeenCalledTimes(4)
    expect(api.put).toHaveBeenNthCalledWith(3, '/api/option/', {
      key: 'LiandongShopUrl',
      value: 'https://shop.example.com',
    })
    expect(api.put).toHaveBeenLastCalledWith('/api/option/', {
      key: 'LiandongEnabled',
      value: true,
    })
  })

  it('keeps newer URL drafts during a save and rejects duplicate submit events while the batch is in flight', async () => {
    const user = userEvent.setup()
    let finish!: (value: { data: { success: boolean } }) => void
    const pending = new Promise<{ data: { success: boolean } }>((resolve) => {
      finish = resolve
    })
    vi.mocked(api.put).mockReturnValueOnce(pending)
    render(<Fixture />)
    await user.click(screen.getByRole('tab', { name: 'Liandong Shop' }))
    await user.type(
      screen.getByRole('textbox', { name: 'Shop URL' }),
      'https://shop.example.com/submitted'
    )
    await user.click(screen.getByRole('button', { name: 'Save all settings' }))
    await waitFor(() => expect(api.put).toHaveBeenCalledTimes(1))
    expect(screen.getByRole('button', { name: 'Saving...' })).toBeDisabled()
    fireEvent.submit(screen.getByRole('form', { name: 'Payment Gateway' }))
    await user.clear(screen.getByRole('textbox', { name: 'Shop URL' }))
    await user.type(
      screen.getByRole('textbox', { name: 'Shop URL' }),
      'https://shop.example.com/newer-draft'
    )
    expect(api.put).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Saving...' })).toBeDisabled()
    await act(async () => finish({ data: { success: true } }))

    expect(screen.getByRole('textbox', { name: 'Shop URL' })).toHaveValue(
      'https://shop.example.com/newer-draft'
    )
    expect(screen.getByText('Unsaved changes')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Save all settings' }))
    await waitFor(() =>
      expect(api.put).toHaveBeenLastCalledWith('/api/option/', {
        key: 'LiandongShopUrl',
        value: 'https://shop.example.com/newer-draft',
      })
    )
    expect(api.put).toHaveBeenCalledTimes(2)
  })

  it('updates URL validation when toggling the enabled switch by keyboard without autosaving', async () => {
    const user = userEvent.setup()
    render(<Fixture />)
    await user.click(screen.getByRole('tab', { name: 'Liandong Shop' }))
    const enabled = screen.getByRole('switch', { name: 'Enable Liandong Shop' })
    const url = screen.getByRole('textbox', { name: 'Shop URL' })
    enabled.focus()
    await user.keyboard(' ')
    expect(enabled).toBeChecked()
    await waitFor(() => expect(url).toHaveAttribute('aria-invalid', 'true'))
    await user.keyboard(' ')
    expect(enabled).not.toBeChecked()
    await waitFor(() => expect(url).toHaveAttribute('aria-invalid', 'false'))
    expect(api.put).not.toHaveBeenCalled()
  })

  it('keeps shared saving locked until compliance is confirmed', async () => {
    const user = userEvent.setup()
    render(
      <Fixture
        complianceDefaults={{
          ...defaults.complianceDefaults,
          confirmed: false,
        }}
      />
    )
    expect(
      screen.getByRole('button', { name: 'Save all settings' })
    ).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Save all settings' }))
    fireEvent.submit(screen.getByRole('form', { name: 'Payment Gateway' }))
    expect(api.put).not.toHaveBeenCalled()
  })
})

describe('Liandong shop URL validation and option contract', () => {
  it.each(['', '   '])('accepts a blank URL only when disabled (%j)', (url) => {
    const schema = createLiandongSettingsSchema(i18next.t)
    expect(
      schema.safeParse({
        ...defaults.liandongDefaultValues,
        LiandongShopUrl: url,
      }).success
    ).toBe(true)
    const result = schema.safeParse({
      ...defaults.liandongDefaultValues,
      LiandongEnabled: true,
      LiandongShopUrl: url,
    })
    expect(result.success).toBe(false)
    if (result.success) {
      throw new Error('Expected an enabled shop to require a URL')
    }
    expect(result.error.issues).toEqual([
      expect.objectContaining({
        path: ['LiandongShopUrl'],
        message: 'Enter a shop URL before enabling Liandong Shop.',
      }),
    ])
  })

  it.each([
    '/relative',
    '//shop.example.com',
    'javascript:alert(1)',
    'https:shop.example.com',
    'https:///shop.example.com',
    'https://user:pass@shop.example.com',
    'https://@shop.example.com',
    'https://shop.example.com/\nshop',
    'https://shop.example.com\n',
    'https://shop.example.com/\u007fshop',
    'https://shop.example.com/\u0085shop',
    'https://shop.example.com\\shop',
    'https://shop.example.com/a b',
    'https://shop.example.com/?q=a\u00a0b',
    'https://shop.example.com/%0d%0a',
    'https://shop.example.com/%C2%85',
    'https://shop.example.com/%zz',
    'https://shop.example.com/?payOrderId=one-order',
    'https://shop.example.com/?PAYORDERID=',
    'https://shop.example.com/?%70ayOrderId=one-order',
  ])(
    'rejects an unsafe or order-specific URL even while disabled (%s)',
    (url) => {
      const schema = createLiandongSettingsSchema(i18next.t)
      for (const enabled of [false, true]) {
        const result = schema.safeParse({
          ...defaults.liandongDefaultValues,
          LiandongEnabled: enabled,
          LiandongShopUrl: url,
        })
        expect(result.success).toBe(false)
        if (result.success) throw new Error('Expected an invalid shop URL')
        expect(result.error.issues).toEqual([
          expect.objectContaining({ path: ['LiandongShopUrl'] }),
        ])
      }
    }
  )

  it.each([
    'https://shop.example.com',
    ' https://shop.example.com/?next=a%2Fb#shop ',
    'http://shop.example.com:8080/store',
    'https://shop.example.com/?from=payOrderId',
  ])(
    'accepts a reusable shop URL without changing its encoded query (%s)',
    (url) => {
      const values = {
        ...defaults.liandongDefaultValues,
        LiandongEnabled: true,
        LiandongShopUrl: url,
      }
      expect(createLiandongSettingsSchema(i18next.t).parse(values)).toEqual(
        values
      )
    }
  )

  it('requires a nonblank display name', () => {
    expect(
      createLiandongSettingsSchema(i18next.t).safeParse({
        ...defaults.liandongDefaultValues,
        LiandongDisplayName: ' ',
      }).success
    ).toBe(false)
  })

  it('accepts valid amount links and rejects malformed, duplicated or unsafe rows', () => {
    const schema = createLiandongSettingsSchema(i18next.t)
    const withLinks = (links: string) => ({
      ...defaults.liandongDefaultValues,
      LiandongAmountLinks: links,
    })
    expect(
      schema.safeParse(
        withLinks(
          '[{"amount":10,"url":"https://shop.example.com/p10"},{"amount":50,"url":"https://shop.example.com/p50"}]'
        )
      ).success
    ).toBe(true)
    expect(schema.safeParse(withLinks('[]')).success).toBe(true)
    expect(schema.safeParse(withLinks('not json')).success).toBe(false)
    expect(schema.safeParse(withLinks('{"amount":1}')).success).toBe(false)
    expect(
      schema.safeParse(
        withLinks('[{"amount":0,"url":"https://shop.example.com"}]')
      ).success
    ).toBe(false)
    expect(
      schema.safeParse(
        withLinks('[{"amount":1.5,"url":"https://shop.example.com"}]')
      ).success
    ).toBe(false)
    expect(
      schema.safeParse(
        withLinks(
          '[{"amount":10,"url":"https://shop.example.com/a"},{"amount":10,"url":"https://shop.example.com/b"}]'
        )
      ).success
    ).toBe(false)
    expect(
      schema.safeParse(
        withLinks(
          '[{"amount":10,"url":"https://shop.example.com/?payOrderId=1"}]'
        )
      ).success
    ).toBe(false)
  })

  it('loads only the current options and does not treat false as a truthy string', () => {
    expect(
      getOptionValue(
        [
          { key: 'LiandongEnabled', value: 'false' },
          { key: 'LiandongDisplayName', value: 'Stored store' },
          { key: 'LiandongShopUrl', value: 'https://shop.example.com' },
          {
            key: 'LiandongAmountLinks',
            value: '[{"amount":10,"url":"https://shop.example.com/p"}]',
          },
          { key: 'LiandongProductLinks', value: 'ignored invalid old mapping' },
          { key: 'LiandongFallbackUrl', value: 'https://legacy.example.com' },
        ],
        defaults.liandongDefaultValues
      )
    ).toEqual({
      LiandongEnabled: false,
      LiandongDisplayName: 'Stored store',
      LiandongShopUrl: 'https://shop.example.com',
      LiandongAmountLinks: '[{"amount":10,"url":"https://shop.example.com/p"}]',
    })
  })

  it('does not infer a shop URL or migrate enablement from legacy mappings or a fallback link', () => {
    const values = getOptionValue(
      [
        { key: 'LiandongEnabled', value: 'true' },
        {
          key: 'LiandongProductLinks',
          value: '[{"amount":10,"url":"https://legacy.example.com/product"}]',
        },
        { key: 'LiandongFallbackUrl', value: 'https://legacy.example.com' },
      ],
      defaults.liandongDefaultValues
    )
    expect(values).toEqual({
      LiandongEnabled: true,
      LiandongDisplayName: '链动小铺',
      LiandongShopUrl: '',
      LiandongAmountLinks: '[]',
    })
    expect(
      createLiandongSettingsSchema(i18next.t).safeParse(values).success
    ).toBe(false)
  })
})
