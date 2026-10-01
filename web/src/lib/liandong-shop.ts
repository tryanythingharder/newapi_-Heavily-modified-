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

export function getLiandongShopUrl(value: unknown): string | null {
  if (typeof value !== 'string' || /\p{Cc}/u.test(value)) return null
  const target = value.trim()
  const authority = target.match(/^https?:\/\/([^/?#]+)/i)?.[1]
  if (!authority || authority.includes('@')) return null
  if (/[\p{Cc}\p{White_Space}\\]/u.test(target)) return null

  try {
    if (/\p{Cc}/u.test(decodeURIComponent(target))) return null
    const url = new URL(target)
    if (!url.hostname || url.username || url.password) return null
    for (const key of url.searchParams.keys()) {
      if (key.toLowerCase() === 'payorderid') return null
    }
    return target
  } catch {
    return null
  }
}
