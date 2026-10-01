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
import type { TFunction } from 'i18next'
import { z } from 'zod'

import { getLiandongShopUrl } from '@/lib/liandong-shop'

export function createLiandongSettingsSchema(t: TFunction) {
  return z
    .object({
      LiandongEnabled: z.boolean(),
      LiandongDisplayName: z
        .string()
        .refine(
          (value) => value.trim().length > 0,
          t('Display name is required')
        ),
      LiandongShopUrl: z.string(),
    })
    .superRefine((values, context) => {
      if (!values.LiandongShopUrl.trim()) {
        if (values.LiandongEnabled) {
          context.addIssue({
            code: 'custom',
            path: ['LiandongShopUrl'],
            message: t('Enter a shop URL before enabling Liandong Shop.'),
          })
        }
        return
      }
      if (!getLiandongShopUrl(values.LiandongShopUrl)) {
        context.addIssue({
          code: 'custom',
          path: ['LiandongShopUrl'],
          message: t(
            'Enter a valid, reusable http:// or https:// shop URL without credentials or payOrderId.'
          ),
        })
      }
    })
}

export type LiandongSettingsValues = z.infer<
  ReturnType<typeof createLiandongSettingsSchema>
>
