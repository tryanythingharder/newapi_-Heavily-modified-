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
import { useEffect } from 'react'

let skinUsers = 0

/**
 * Turns on the console skin (html.fxc-on) while a user console page is
 * mounted. Counted, so a page transition that briefly mounts two pages
 * does not flicker the skin off.
 */
export function useConsoleSkin() {
  useEffect(() => {
    skinUsers += 1
    document.documentElement.classList.add('fxc-on')
    return () => {
      skinUsers -= 1
      if (skinUsers <= 0) {
        skinUsers = 0
        document.documentElement.classList.remove('fxc-on')
      }
    }
  }, [])
}
