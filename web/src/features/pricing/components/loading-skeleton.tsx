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

const CARD_KEYS = ['a', 'b', 'c', 'd', 'e', 'f']
const ROW_KEYS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j']
const MAGNET_KEYS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l']

/** Placeholder doors in the model square's own shapes while prices load. */
export function LoadingSkeleton(props: LoadingSkeletonProps) {
  return (
    <div className='pz-stack' aria-busy='true'>
      <section className='pz-door pz-door-top'>
        <div className='pz-skel-hero'>
          <i className='pz-skel' style={{ width: 160, height: 14 }} />
          <i
            className='pz-skel'
            style={{ width: 'min(620px, 80%)', height: 96 }}
          />
          <i
            className='pz-skel'
            style={{ width: 'min(420px, 60%)', height: 14 }}
          />
        </div>
        <div className='pz-magnets'>
          {MAGNET_KEYS.map((key) => (
            <i key={key} className='pz-skel pz-skel-magnet' />
          ))}
        </div>
      </section>
      <div className='pz-handle' aria-hidden>
        <i />
      </div>
      <section className='pz-door pz-door-main'>
        <i className='pz-skel' style={{ width: '100%', height: 64 }} />
        <div className='pz-body'>
          <div className='pz-side'>
            <i className='pz-skel' style={{ width: '100%', height: 420 }} />
          </div>
          {props.viewMode === VIEW_MODES.TABLE ? (
            <div className='pz-results'>
              {ROW_KEYS.map((key) => (
                <i key={key} className='pz-skel pz-skel-row' />
              ))}
            </div>
          ) : (
            <div className='pz-results pz-grid grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3'>
              {CARD_KEYS.map((key) => (
                <i key={key} className='pz-skel pz-skel-card' />
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
