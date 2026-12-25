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

import {
  NEW_API_FOOTER_ATTRIBUTION_KEY,
  useDefaultFooterColumns,
  useLegalLinks,
  type FooterLink,
} from '@/components/layout/hooks/use-footer-content'
import { useSystemConfig } from '@/hooks/use-system-config'

function FootLink({ link }: { link: FooterLink }) {
  const { t } = useTranslation()
  if (link.href.startsWith('http')) {
    return (
      <a href={link.href} target='_blank' rel='noopener noreferrer'>
        {t(link.text)}
      </a>
    )
  }
  return <Link to={link.href}>{t(link.text)}</Link>
}

/**
 * The home page footer, drawn like the prototype's: cream type on the dark
 * floor under the fridge. Same content and settings as the shared Footer:
 * admin custom footer HTML, demo-site link columns, legal links, copyright
 * and the project attribution.
 */
export function FridgeFooter() {
  const { t } = useTranslation()
  const { systemName, logo, footerHtml, demoSiteEnabled } = useSystemConfig()
  const columns = useDefaultFooterColumns()
  const legal = useLegalLinks()
  const name = systemName || 'New API'
  const year = new Date().getFullYear()

  const attribution = (
    <span className='fz-attr'>
      &copy; {year}{' '}
      <a href='https://github.com/QuantumNous/new-api' target='_blank' rel='noopener noreferrer'>
        {t('New API')}
      </a>
      . {t(NEW_API_FOOTER_ATTRIBUTION_KEY)}
    </span>
  )
  const legalLinks = legal.map((item) => (
    <Link key={item.key} to={item.href}>
      {item.label}
    </Link>
  ))

  if (footerHtml) {
    return (
      <footer className='fz-ft'>
        <div className='fz-ft-row'>
          <div className='custom-footer fz-ft-custom' dangerouslySetInnerHTML={{ __html: footerHtml }} />
          <div className='fz-ft-meta'>
            {legalLinks}
            {attribution}
          </div>
        </div>
      </footer>
    )
  }

  return (
    <footer className='fz-ft'>
      <div className='fz-ft-top'>
        <Link to='/' className='fz-ft-brand'>
          <span className='fz-mark' aria-hidden='true'>
            {logo ? <img src={logo} alt='' onError={(e) => (e.currentTarget.style.display = 'none')} /> : null}
            <span className='fz-ring' />
          </span>
          <span>
            <b>{name}</b>
            <small>{t('Powerful API Management Platform')}</small>
          </span>
        </Link>
        {demoSiteEnabled && (
          <div className='fz-ft-cols'>
            {columns.map((col) => (
              <div key={col.title}>
                <span className='fz-ft-h'>{t(col.title)}</span>
                <ul>
                  {col.links.map((link) => (
                    <li key={`${link.text}:${link.href}`}>
                      <FootLink link={link} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className='fz-ft-row'>
        <div className='fz-ft-meta'>
          <span>
            &copy; {year} {name}. {t('footer.defaultCopyright')}
          </span>
          {legalLinks}
        </div>
        {attribution}
      </div>
    </footer>
  )
}
