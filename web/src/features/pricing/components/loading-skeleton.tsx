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
import { VIEW_MODES, type ViewMode } from '../constants'

export interface LoadingSkeletonProps {
  viewMode?: ViewMode
}

const CARD_KEYS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']
const ROW_KEYS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j']

/** V7 paper-ticket skeleton while /api/pricing loads. */
export function LoadingSkeleton(props: LoadingSkeletonProps) {
  return (
    <div aria-busy='true'>
      <div className='pz-hero'>
        <div className='pz-wrap'>
          <div className='pz-hero-a'>
            <div className='pz-skel-col'>
              <i className='pz-skel' style={{ width: 220, height: 14 }} />
              <i
                className='pz-skel'
                style={{ width: 'min(520px, 80vw)', height: 64 }}
              />
            </div>
            <i className='pz-skel' style={{ width: 420, height: 64 }} />
          </div>
          <i
            className='pz-skel'
            style={{ width: '100%', height: 40, marginBottom: 12 }}
          />
        </div>
      </div>
      <div className='pz-wrap'>
        <div className='pz-body'>
          <div className='pz-side'>
            <i className='pz-skel' style={{ width: '100%', height: 420 }} />
          </div>
          {props.viewMode === VIEW_MODES.TABLE ? (
            <div className='pz-results space-y-2'>
              {ROW_KEYS.map((key) => (
                <i key={key} className='pz-skel pz-skel-row' />
              ))}
            </div>
          ) : (
            <div className='pz-results pz-grid grid grid-cols-1 gap-5 min-[1400px]:grid-cols-4 md:grid-cols-2 xl:grid-cols-3'>
              {CARD_KEYS.map((key) => (
                <i key={key} className='pz-skel pz-skel-card' />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
