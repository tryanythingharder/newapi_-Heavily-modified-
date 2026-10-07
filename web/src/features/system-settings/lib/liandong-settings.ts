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

export const MAX_LIANDONG_AMOUNT_LINKS = 12

export type LiandongAmountLinkRow = {
  amount: number
  url: string
}

export function normalizeAmountLinksJson(rows: LiandongAmountLinkRow[]) {
  return JSON.stringify(
    [...rows].sort((a, b) => a.amount - b.amount),
    null,
    2
  )
}

const liandongAmountLinkRowSchema = z.object({
  amount: z.number().int().positive(),
  url: z.string().min(1),
})

function parseAmountLinkRows(value: string): unknown[] | null {
  if (!value.trim()) return []
  try {
    const parsed: unknown = JSON.parse(value)
    return Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

export function parseLiandongAmountLinks(
  value: string
): LiandongAmountLinkRow[] {
  const rows = parseAmountLinkRows(value)
  if (rows === null) return []
  return rows
    .map((row) => liandongAmountLinkRowSchema.safeParse(row))
    .filter((result) => result.success)
    .map((result) => result.data)
}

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
      LiandongAmountLinks: z.string().superRefine((value, context) => {
        const rows = parseAmountLinkRows(value)
        if (rows === null) {
          context.addIssue({
            code: 'custom',
            path: ['LiandongAmountLinks'],
            message: t('Amount links must be a JSON array of {amount, url}.'),
          })
          return
        }
        if (rows.length > MAX_LIANDONG_AMOUNT_LINKS) {
          context.addIssue({
            code: 'custom',
            path: ['LiandongAmountLinks'],
            message: t('At most {{count}} amount links are allowed.', {
              count: MAX_LIANDONG_AMOUNT_LINKS,
            }),
          })
          return
        }
        const seen = new Set<number>()
        for (const [index, row] of rows.entries()) {
          const parsed = liandongAmountLinkRowSchema.safeParse(row)
          if (!parsed.success) {
            context.addIssue({
              code: 'custom',
              path: ['LiandongAmountLinks'],
              message: t(
                'Row {{index}} needs a positive whole amount and a valid URL.',
                { index: index + 1 }
              ),
            })
            return
          }
          if (seen.has(parsed.data.amount)) {
            context.addIssue({
              code: 'custom',
              path: ['LiandongAmountLinks'],
              message: t('Amount {{amount}} is configured more than once.', {
                amount: parsed.data.amount,
              }),
            })
            return
          }
          seen.add(parsed.data.amount)
          if (!getLiandongShopUrl(parsed.data.url)) {
            context.addIssue({
              code: 'custom',
              path: ['LiandongAmountLinks'],
              message: t(
                'Row {{index}} URL must be a reusable http(s) shop link without payOrderId.',
                { index: index + 1 }
              ),
            })
            return
          }
        }
      }),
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
