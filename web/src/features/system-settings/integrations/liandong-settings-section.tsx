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
import { useFormContext } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { getLiandongShopUrl } from '@/lib/liandong-shop'

import {
  SettingsFormGrid,
  SettingsSwitchContent,
  SettingsSwitchItem,
} from '../components/settings-form-layout'
import type { LiandongSettingsValues } from '../lib/liandong-settings'
import { LiandongAmountLinksEditor } from './liandong-amount-links-editor'

export type { LiandongSettingsValues } from '../lib/liandong-settings'

// The parent owns all three fields so switching tabs retains incomplete drafts.
export function LiandongSettingsSection() {
  const { t } = useTranslation()
  const form = useFormContext<LiandongSettingsValues>()
  const shopUrl = form.watch('LiandongShopUrl')
  const shopConfigured = !!getLiandongShopUrl(shopUrl)

  return (
    <div className='min-w-0 space-y-5'>
      <div>
        <h3 className='text-lg font-medium'>{t('Liandong Shop')}</h3>
        <p className='text-muted-foreground text-sm'>
          {t(
            'Embed your redemption-code shop in the wallet. Users choose products and amounts in the shop.'
          )}
        </p>
      </div>

      <Alert>
        <AlertTitle>{t('Setup and redemption requirements')}</AlertTitle>
        <AlertDescription className='space-y-2'>
          <p>
            {t(
              'Generate new-api redemption codes and upload them to your shop. After purchase, users must enter the code in the wallet redemption field.'
            )}
          </p>
          <p>
            {t(
              'This embedded shop does not use payment callbacks or automatic credit. Credit is added only after successful manual redemption.'
            )}
          </p>
          <p>
            {t(
              'The provider or browser may block iframe embedding. Users can open the same shop link in a new tab instead.'
            )}
          </p>
        </AlertDescription>
      </Alert>

      <SettingsFormGrid>
        <FormField
          control={form.control}
          name='LiandongEnabled'
          render={({ field }) => (
            <SettingsSwitchItem>
              <SettingsSwitchContent>
                <FormLabel>{t('Enable Liandong Shop')}</FormLabel>
                <FormDescription className='text-xs'>
                  {t('Requires a valid shop URL before enabling.')}
                </FormDescription>
              </SettingsSwitchContent>
              <FormControl>
                <Switch
                  ref={field.ref}
                  name={field.name}
                  onBlur={field.onBlur}
                  checked={field.value}
                  onCheckedChange={(checked) => {
                    field.onChange(checked)
                    void form.trigger('LiandongShopUrl')
                  }}
                />
              </FormControl>
            </SettingsSwitchItem>
          )}
        />
        <FormField
          control={form.control}
          name='LiandongDisplayName'
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('Display name')}</FormLabel>
              <FormControl>
                <Input {...field} placeholder={t('Liandong Shop')} />
              </FormControl>
              <FormDescription className='text-xs'>
                {t(
                  'Shown as the embedded shop section title on the wallet page.'
                )}
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name='LiandongShopUrl'
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('Shop URL')}</FormLabel>
              <FormControl>
                <Input
                  {...field}
                  type='text'
                  inputMode='url'
                  placeholder='https://shop.example.com'
                />
              </FormControl>
              <FormDescription className='text-xs'>
                {t(
                  'Use a fixed, reusable shop home URL, not a cashier link for a single order or a URL containing payOrderId.'
                )}
              </FormDescription>
              <FormDescription className='text-xs'>
                {t(
                  'To open a specific category directly, paste the category link copied from your shop provider backend.'
                )}
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
      </SettingsFormGrid>

      <FormField
        control={form.control}
        name='LiandongAmountLinks'
        render={({ field }) => (
          <FormItem>
            <div>
              <FormLabel>{t('Amount tiles')}</FormLabel>
              <FormDescription className='text-xs'>
                {t(
                  'Optional. Map wallet amounts to fixed product links so users land on the right product directly. Redemption stays manual.'
                )}
              </FormDescription>
            </div>
            <FormControl>
              <LiandongAmountLinksEditor
                value={field.value}
                onChange={field.onChange}
                shopConfigured={shopConfigured}
              />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />

      <p className='text-muted-foreground text-xs'>
        {t(
          'Use Save all settings to save changes from every payment tab together.'
        )}
      </p>
    </div>
  )
}
