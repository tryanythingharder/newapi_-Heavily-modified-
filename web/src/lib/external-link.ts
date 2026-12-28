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

/**
 * Anchor attributes for a navigation link to another site.
 *
 * Links default to a new tab. A `sameTab` link (such as the canvas site, which
 * is part of the same product) replaces the current page instead; `noopener`
 * still keeps the destination from reaching back through `window.opener`.
 */
export function externalLinkProps(link: { sameTab?: boolean }): {
  target?: '_blank'
  rel: string
} {
  if (link.sameTab) return { rel: 'noopener' }
  return { target: '_blank', rel: 'noopener noreferrer' }
}
