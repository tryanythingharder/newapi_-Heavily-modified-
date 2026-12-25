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
import { useNavigate, useRouter } from '@tanstack/react-router'
import { ArrowLeft, Home } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { StickerButton } from '@/components/fridge'

import { ErrorDoor } from './error-door'

export function NotFoundError() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { history } = useRouter()
  return (
    <ErrorDoor
      code={404}
      tone='orange'
      latin='THIS ONE FELL OFF.'
      title={t('Oops! Page Not Found!')}
      description={
        <>
          {t("It seems like the page you're looking for")}{' '}
          {t('does not exist or might have been removed.')}
        </>
      }
      actions={
        <>
          <StickerButton
            tone='cream'
            tilt={-1.5}
            onClick={() => history.go(-1)}
          >
            <ArrowLeft />
            {t('Go Back')}
          </StickerButton>
          <StickerButton
            tone='ink'
            tilt={1}
            onClick={() => navigate({ to: '/' })}
          >
            <Home />
            {t('Back to Home')}
          </StickerButton>
        </>
      }
    />
  )
}
