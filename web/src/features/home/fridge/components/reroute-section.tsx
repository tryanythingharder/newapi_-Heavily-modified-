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
import { useTranslation } from 'react-i18next'

import { formatBillingCurrencyFromUSD } from '@/lib/currency'

import { ILLUSTRATIVE_REROUTE } from '../constants'
import { formatRatio } from '../provider-data'
import { Headline } from './headline'
import { MagnetSticker } from './magnet-sticker'

type RerouteSectionProps = {
  /** 0 idle, 1 got a 429, 2 switching, 3 the next route answered */
  step: number
  flat: boolean
  onAgain: () => void
}

/** "429 falls off, the next route snaps on" (illustrative request). */
export function RerouteSection(props: RerouteSectionProps) {
  const { t } = useTranslation()
  const demo = ILLUSTRATIVE_REROUTE
  const zero = formatBillingCurrencyFromUSD(0, { digitsSmall: 2, abbreviate: false })
  const cost = formatBillingCurrencyFromUSD(demo.costUSD, { digitsSmall: 4, digitsLarge: 4, abbreviate: false })
  const lineClass = (n: number) => (props.step >= n ? 'on' : undefined)

  return (
    <section
      className='sec'
      id='reroute'
      data-section='reroute'
      data-step={props.step}
      aria-labelledby='fridge-reroute-title'
    >
      <div className='door door-reroute'>
        <div className='tex' aria-hidden='true' />
        <div>
          <div className='rr-h'>
            <h2 className='hl1' id='fridge-reroute-title'>
              <Headline k='rr1' text={t('Dropped? Switch lines')} />
            </h2>
            <div className='hl2'>
              <Headline k='rr2' text={t('Dropped calls are free')} />
            </div>
          </div>
          <div className='rr-facts'>
            <div>
              <b>429</b>
              {t('Upstream overloaded: that magnet drops off by itself')}
            </div>
            <div>
              <b>0.3s</b>
              {t("The next route's magnet slides over and snaps on")}
            </div>
            <div>
              <b>{zero}</b>
              {t('The dropped attempt costs nothing, and every call is logged')}
            </div>
          </div>
        </div>
        <div className='rr-board' data-fx='rr-board'>
          <div className='slip'>
            <span className='pin' data-fx='rr-pin' />
            <div className='req'>
              <span>{demo.path}</span>
              <b>{demo.model}</b>
            </div>
            <ol>
              <li className={lineClass(1)}>
                <span className='n'>#1</span>
                <span>{t('Route A · Claude discount {{ratio}}', { ratio: formatRatio(demo.ratioA) })}</span>
                <span className='c bad'>429</span>
                <code>{zero}</code>
              </li>
              <li className={lineClass(2)}>
                <span className='n'>#2</span>
                <span>{t('Auto switch · {{seconds}}s', { seconds: demo.switchSeconds })}</span>
                <span className='c'>→</span>
                <code />
              </li>
              <li className={lineClass(3)}>
                <span className='n'>#3</span>
                <span>{t('Route B · Claude official key {{ratio}}', { ratio: formatRatio(demo.ratioB) })}</span>
                <span className='c ok'>200</span>
                <code>{cost}</code>
              </li>
            </ol>
            <div className='sum'>
              <span>{t('Only the successful attempt is billed')}</span>
              <b>{cost}</b>
            </div>
          </div>
          {props.flat && (
            <>
              <span className='rr-mag a'>
                <MagnetSticker icon='Claude.Color' size={92} />
              </span>
              <span className='rr-mag b'>
                <MagnetSticker icon='Claude.Color' size={92} />
              </span>
            </>
          )}
          <span className='rtag a' data-fx='rr-tag-a'>
            {t('Route A · discount')}
          </span>
          <span className='rtag b' data-fx='rr-tag-b'>
            <span className='wait'>{t('Route B · official key · standby')}</span>
            <span className='took'>{t('Route B · official key · took over')}</span>
          </span>
          <div className='stamp st429' aria-hidden={props.step < 1}>
            429<small>{t('Upstream busy · not billed')}</small>
          </div>
          <div className='stamp st200' aria-hidden={props.step < 3}>
            200 OK<small>{t('Switched routes, finished anyway')}</small>
          </div>
          <button type='button' className='again' onClick={props.onAgain}>
            {t('Drop it again ↻')}
          </button>
        </div>
      </div>
    </section>
  )
}
