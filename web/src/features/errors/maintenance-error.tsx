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

import { StickerButton } from '@/components/fridge'

import { ErrorDoor } from './error-door'

export function MaintenanceError() {
  const { t } = useTranslation()
  return (
    <ErrorDoor
      code={503}
      tone='cream'
      latin='BACK IN A MINUTE.'
      title={t('Website is under maintenance!')}
      description={
        <>
          {t('The site is not available at the moment.')}{' '}
          {t("We'll be back online shortly.")}
        </>
      }
      actions={
        <StickerButton tone='cream' tilt={-1}>
          {t('Learn more')}
        </StickerButton>
      }
    />
  )
}
