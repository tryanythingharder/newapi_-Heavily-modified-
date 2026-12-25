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
import { Loader2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import {
  Field,
  FridgeDialog,
  FridgeInput,
  StickerButton,
} from '@/components/fridge'

type WeChatCodeDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Official-account QR image from /api/status; empty when not configured. */
  qrCodeUrl: string
  code: string
  onCodeChange: (code: string) => void
  submitting: boolean
  submitDisabled: boolean
  onSubmit: () => void
}

/** WeChat sign-in: scan the official account QR, then enter the code it replies with. */
export function WeChatCodeDialog(props: WeChatCodeDialogProps) {
  const { t } = useTranslation()
  return (
    <FridgeDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      pin='mint'
      title={t('WeChat sign in')}
      description={t(
        'Scan the QR code to follow the official account and reply with “验证码” to receive your verification code.'
      )}
      contentClassName='max-w-sm'
      headerClassName='text-left'
      contentHeight='auto'
      bodyClassName='space-y-5'
      footer={
        <>
          <StickerButton
            type='button'
            tone='cream'
            size='sm'
            onClick={() => props.onOpenChange(false)}
            disabled={props.submitting}
          >
            {t('Cancel')}
          </StickerButton>
          <StickerButton
            type='button'
            tone='ink'
            size='sm'
            onClick={props.onSubmit}
            disabled={props.submitDisabled}
          >
            {props.submitting ? <Loader2 className='animate-spin' /> : null}
            {t('Confirm')}
          </StickerButton>
        </>
      }
    >
      {props.qrCodeUrl ? (
        <div className='au-qr'>
          <img src={props.qrCodeUrl} alt={t('WeChat login QR code')} />
          <span className='fz-tag' data-tone='mint'>
            {t('Scan with WeChat')}
          </span>
        </div>
      ) : (
        <p className='fz-hint'>
          {t('QR code is not configured. Please contact support.')}
        </p>
      )}
      <Field id='wechat-code' label={t('Verification code')}>
        <FridgeInput
          id='wechat-code'
          mono
          placeholder={t('Enter the verification code')}
          value={props.code}
          onChange={(event) => props.onCodeChange(event.target.value)}
          autoComplete='one-time-code'
        />
      </Field>
    </FridgeDialog>
  )
}
