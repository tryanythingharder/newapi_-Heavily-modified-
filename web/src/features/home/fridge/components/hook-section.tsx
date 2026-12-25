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
import { useState, type CSSProperties, type MouseEvent } from 'react'
import { Trans, useTranslation } from 'react-i18next'

import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard'

import { Headline, LatinLine } from './headline'

type HookSectionProps = {
  /** server address without a trailing slash, e.g. https://api.example.com */
  origin: string
  /** a model this site really serves, used in the curl sample */
  sampleModel: string
  siteName: string
  onKnock: (pin: Element) => void
}

const CARD_TILT = [-2, 1.6, -1.2, 2.2]
const CARD_COLORS = ['#C8643B', '#0A0A0A', '#2F6BD9', '#2A9D8F']

/** "One base_url": the address ticket plus four client config cards. */
export function HookSection(props: HookSectionProps) {
  const { t } = useTranslation()
  const { copyToClipboard } = useCopyToClipboard()
  const [copied, setCopied] = useState<string | null>(null)
  const root = props.origin
  const v1 = `${root}/v1`
  const providerId = props.siteName.toLowerCase().replaceAll(/[^a-z0-9]+/g, '') || 'relay'

  const cards = [
    {
      name: 'Claude Code',
      how: <Trans i18nKey='Set the env var to the <b>root address</b>, without /v1' components={{ b: <b /> }} />,
      code: [['export ANTHROPIC_BASE_URL=', root], ['\nexport ANTHROPIC_AUTH_TOKEN=sk-…', '']],
      copy: `export ANTHROPIC_BASE_URL=${root}\nexport ANTHROPIC_AUTH_TOKEN=sk-your-key`,
    },
    {
      name: 'Codex',
      how: <Trans i18nKey='Add a block to ~/.codex/config.toml, use <b>/v1</b>' components={{ b: <b /> }} />,
      code: [[`[model_providers.${providerId}]\nbase_url = "`, v1], ['"\nenv_key = "RELAY_API_KEY"', '']],
      copy: `[model_providers.${providerId}]\nname = "${props.siteName}"\nbase_url = "${v1}"\nenv_key = "RELAY_API_KEY"`,
    },
    {
      name: 'Cursor',
      how: <Trans i18nKey='Models → Override OpenAI Base URL, use <b>/v1</b>' components={{ b: <b /> }} />,
      code: [['Override OpenAI Base URL\n', v1], ['\nAPI Key = sk-…', '']],
      copy: v1,
    },
    {
      name: 'curl',
      how: <Trans i18nKey='Any OpenAI-compatible SDK works the same, use <b>/v1</b>' components={{ b: <b /> }} />,
      code: [
        ['curl ', v1],
        [`/chat/completions \\\n -H "Authorization: Bearer $API_KEY" \\\n -d '{"model":"${props.sampleModel}",…}'`, ''],
      ],
      copy: `curl ${v1}/chat/completions \\\n  -H "Authorization: Bearer $API_KEY" -H "Content-Type: application/json" \\\n  -d '{"model":"${props.sampleModel}","messages":[{"role":"user","content":"${t('Hello')}"}]}'`,
    },
  ]

  const copy = async (key: string, text: string, e: MouseEvent<HTMLElement>) => {
    const pin = e.currentTarget.querySelector('[data-pin]')
    if (pin) props.onKnock(pin)
    if (await copyToClipboard(text)) setCopied(key)
  }

  return (
    <section className='sec' id='hook' data-section='hook' aria-labelledby='fridge-hook-title'>
      <div className='door door-hook'>
        <div className='tex' aria-hidden='true' />
        <div className='lead'>
          <div>
            <div className='hk-lat' aria-hidden='true'>
              <LatinLine k='lat2' />
            </div>
            <h2 className='hk-h' id='fridge-hook-title'>
              <Headline k='hook' text={t('Stick it on and call')} />
            </h2>
            <p>
              <Trans
                i18nKey='One address for every model. OpenAI-format tools use <c>/v1</c>; Claude Code uses the <b>root address</b> (it appends <c>/v1/messages</c> itself).'
                components={{ c: <code />, b: <b /> }}
              />
            </p>
          </div>
          <button
            type='button'
            className='ticket'
            aria-label={t('Copy base_url')}
            onClick={(e) => copy('ticket', v1, e)}
          >
            <span className='pin' data-pin='ring' />
            <span className='k'>
              BASE_URL<em>{copied === 'ticket' ? t('Copied ✓') : t('Click to copy')}</em>
            </span>
            <code>{v1}</code>
            <span className='r'>
              <span>{t('Claude Code uses the root address')}</span>
              <code>{root}</code>
            </span>
          </button>
        </div>
        <div className='cards'>
          {cards.map((c, i) => (
            <button
              key={c.name}
              type='button'
              className={copied === c.name ? 'card done' : 'card'}
              style={{ '--r': `${CARD_TILT[i]}deg` } as CSSProperties}
              aria-label={t('Copy {{name}} config', { name: c.name })}
              onClick={(e) => copy(c.name, c.copy, e)}
            >
              <span
                className='pin'
                data-pin='dot'
                data-color={CARD_COLORS[i]}
                style={{ '--pin': CARD_COLORS[i] } as CSSProperties}
              />
              <h3>{c.name}</h3>
              <span className='how'>
                {c.how}
              </span>
              <pre>
                {c.code.map(([plain, hi]) => (
                  <span key={plain}>
                    {plain}
                    {hi && <i>{hi}</i>}
                  </span>
                ))}
              </pre>
              <span className='cpb'>{copied === c.name ? t('Copied ✓') : t('Copy config')}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}
