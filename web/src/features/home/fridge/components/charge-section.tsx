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
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import type { CSSProperties } from 'react'

import { ILLUSTRATIVE_COUPONS } from '../constants'
import { Headline } from './headline'

type ChargeSectionProps = {
  /** where the free-key magnet leads: sign up, sign in or the key console */
  target: '/sign-up' | '/sign-in' | '/keys'
  engine: boolean
  phase: 'idle' | 'popped' | 'pulled'
  onActivate: () => void
}

/** Recharge rules (illustrative) and the big "free key" magnet. */
export function ChargeSection(props: ChargeSectionProps) {
  const { t } = useTranslation()
  const toKeys = props.target === '/keys'
  let tip = t('↑ Grab this big magnet and pull it off')
  if (props.phase === 'popped') tip = t('Got it! Let go ↓')
  if (props.phase === 'pulled') tip = toKeys ? t('Taking you to your keys…') : t('Taking you to sign up…')

  return (
    <section className='sec' id='charge' data-section='charge' aria-labelledby='fridge-charge-title'>
      <div className='door door-charge'>
        <div className='tex' aria-hidden='true' />
        <h2 className='cg-h' id='fridge-charge-title'>
          <Headline k='charge' text={t('Grab ¥2 and play')} />
        </h2>
        <p className='cg-sub'>
          {t('No monthly fee, no card needed. Your balance never expires and failed requests cost nothing.')}
        </p>
        <div className='coupons'>
          {ILLUSTRATIVE_COUPONS.map((c) => (
            <div key={c.titleKey} className='cp' style={{ '--r': `${c.rotate}deg` } as CSSProperties}>
              <span
                className='pin'
                data-pin='dot'
                data-color={c.color}
                style={{ '--pin': c.color } as CSSProperties}
              />
              <span className='big'>
                {c.big}
                {c.unit && <small> {c.unit === 'CNY' ? t('CNY') : c.unit}</small>}
              </span>
              <div className='t'>{t(c.titleKey)}</div>
              <div className='d'>{t(c.descKey)}</div>
            </div>
          ))}
        </div>
        <div className='cta-zone'>
          <button
            type='button'
            className='cta-hit'
            data-fx='cta'
            aria-label={t('Get a free key: pull this big magnet off, or press Enter')}
            onClick={props.engine ? undefined : props.onActivate}
          >
            <span className='fb'>{t('Get a free KEY')}</span>
          </button>
          <div className='cta-tip' aria-live='polite'>
            {tip}
          </div>
          {props.phase === 'pulled' && (
            <div className='keyout'>
              <b>{toKeys ? t('Your keys are one step away') : t('Your key is one step away')}</b>
              <Link to={props.target}>{toKeys ? t('Open my keys →') : t('Sign up now →')}</Link>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
