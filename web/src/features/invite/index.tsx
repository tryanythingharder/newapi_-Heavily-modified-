import { Clock, TrendingUp, Users, Wallet } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { SectionPageLayout } from '@/components/layout'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { transferAffiliateQuota } from '@/features/wallet/api'
import { TransferDialog } from '@/features/wallet/components/dialogs/transfer-dialog'
import { generateAffiliateLink } from '@/features/wallet/lib/affiliate'
import { getAffiliateRebates, getSelf, type AffiliateRebateItem } from '@/lib/api'
import { formatQuota } from '@/lib/format'

type AffiliateUser = {
  aff_code?: string
  aff_count?: number
  aff_quota?: number
  aff_history_quota?: number
}

export function InvitePage() {
  const { t } = useTranslation()
  const [user, setUser] = useState<AffiliateUser | null>(null)
  const [rebates, setRebates] = useState<AffiliateRebateItem[]>([])
  const [pendingQuota, setPendingQuota] = useState(0)
  const [loading, setLoading] = useState(true)
  const [transferOpen, setTransferOpen] = useState(false)
  const [transferring, setTransferring] = useState(false)

  const load = useCallback(async () => {
    try {
      const [self, rebateRes] = await Promise.all([getSelf(), getAffiliateRebates()])
      if (self?.success && self.data) {
        setUser(self.data as AffiliateUser)
      }
      if (rebateRes?.success && rebateRes.data) {
        setRebates(rebateRes.data.items ?? [])
        setPendingQuota(rebateRes.data.pending_quota ?? 0)
      }
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error('Failed to load affiliate data:', error)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const affiliateLink = generateAffiliateLink(user?.aff_code ?? '')
  const available = user?.aff_quota ?? 0

  const handleTransfer = async (amount: number) => {
    setTransferring(true)
    try {
      const res = await transferAffiliateQuota({ quota: amount })
      if (res?.success) {
        await load()
        return true
      }
      return false
    } catch {
      return false
    } finally {
      setTransferring(false)
    }
  }

  const stats = [
    {
      label: t('Invited Users'),
      value: String(user?.aff_count ?? 0),
      icon: Users,
    },
    {
      label: t('Total Rebates'),
      value: formatQuota(user?.aff_history_quota ?? 0),
      icon: TrendingUp,
    },
    {
      label: t('Available'),
      value: formatQuota(available),
      icon: Wallet,
    },
    {
      label: t('Settling'),
      value: formatQuota(pendingQuota),
      icon: Clock,
    },
  ]

  if (loading) {
    return (
      <div className='space-y-4'>
        <Skeleton className='h-8 w-40' />
        <div className='grid gap-3 sm:grid-cols-2 lg:grid-cols-4'>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className='h-24 rounded-xl' />
          ))}
        </div>
        <Skeleton className='h-40 rounded-xl' />
      </div>
    )
  }

  return (
    <SectionPageLayout>
      <SectionPageLayout.Content>
        <div className='mg-page mx-auto flex w-full max-w-7xl flex-col gap-4 sm:gap-5'>
          <div className='mg-page-head'>
            <div>
              <span className='mg-eyebrow'>
                <span className='mg-idx'>09</span>INVITE — 邀请返利
              </span>
              <h1 className='mg-title'>
                邀请返利<span className='mg-dot'>。</span>
              </h1>
              <p className='mg-sub'>
                {t(
                  'Invite friends to sign up. When they top up with a redemption code for the first time, you earn a rebate.'
                )}
              </p>
            </div>
            <div className='mg-actions'>
              <Button
                size='sm'
                onClick={() => setTransferOpen(true)}
                disabled={available <= 0}
              >
                <Wallet className='size-4' />
                {t('Transfer to Balance')}
              </Button>
            </div>
          </div>

      <div className='grid gap-3 sm:grid-cols-2 lg:grid-cols-4'>
        {stats.map((item) => (
          <Card key={item.label} className='py-0'>
            <CardContent className='flex items-center gap-3 p-4'>
              <div className='bg-muted flex size-9 shrink-0 items-center justify-center rounded-lg'>
                <item.icon className='size-4' />
              </div>
              <div className='min-w-0'>
                <div className='text-muted-foreground truncate text-xs'>{item.label}</div>
                <div className='truncate text-lg font-semibold tabular-nums'>{item.value}</div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader className='pb-3'>
          <CardTitle className='text-base'>{t('Your invite link')}</CardTitle>
        </CardHeader>
        <CardContent className='space-y-3'>
          <div className='flex items-center gap-2'>
            <Input value={affiliateLink} readOnly className='font-mono text-xs' />
            <CopyButton
              value={affiliateLink}
              variant='outline'
              tooltip={t('Copy referral link')}
              aria-label={t('Copy referral link')}
            />
          </div>
          <div className='flex flex-wrap items-center gap-3'>
            <div className='text-muted-foreground text-sm'>
              {t('Invitation code')}:{' '}
              <span className='text-foreground font-mono'>{user?.aff_code || '—'}</span>
            </div>
            <Button
              size='sm'
              onClick={() => setTransferOpen(true)}
              disabled={available <= 0}
              className='ml-auto'
            >
              {t('Transfer to Balance')}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className='pb-3'>
          <CardTitle className='text-base'>{t('How it works')}</CardTitle>
        </CardHeader>
        <CardContent className='text-muted-foreground space-y-1.5 text-sm'>
          <p>1. {t('Share your invite link; new users register through it.')}</p>
          <p>
            2.{' '}
            {t(
              'When an invited user tops up with a redemption code for the first time, you earn a percentage of the code value.'
            )}
          </p>
          <p>
            3.{' '}
            {t(
              'The rebate is held for 48 hours and then credited to your invitation quota automatically.'
            )}
          </p>
          <p>4. {t('Transfer invitation quota to your balance and use it for API calls.')}</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className='pb-3'>
          <CardTitle className='text-base'>{t('Rebate details')}</CardTitle>
        </CardHeader>
        <CardContent>
          {rebates.length === 0 ? (
            <p className='text-muted-foreground py-6 text-center text-sm'>
              {t('No rebates yet. Share your link to get started.')}
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('Invited User')}</TableHead>
                  <TableHead>{t('Top-up')}</TableHead>
                  <TableHead>{t('Rate')}</TableHead>
                  <TableHead>{t('Rebate')}</TableHead>
                  <TableHead>{t('Status')}</TableHead>
                  <TableHead>{t('Time')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rebates.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className='font-medium'>{item.invitee}</TableCell>
                    <TableCell className='tabular-nums'>{formatQuota(item.base_quota)}</TableCell>
                    <TableCell className='tabular-nums'>{item.rate}%</TableCell>
                    <TableCell className='font-semibold tabular-nums'>
                      +{formatQuota(item.rebate_quota)}
                    </TableCell>
                    <TableCell>
                      {item.status === 2 ? (
                        <span className='text-emerald-600'>{t('Credited')}</span>
                      ) : item.status === 3 ? (
                        <span className='text-muted-foreground'>{t('Canceled')}</span>
                      ) : (
                        <span className='text-amber-600'>{t('Settling')}</span>
                      )}
                    </TableCell>
                    <TableCell className='text-muted-foreground text-xs'>
                      {new Date(item.created_time * 1000).toLocaleString()}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

          <TransferDialog
            open={transferOpen}
            onOpenChange={setTransferOpen}
            onConfirm={handleTransfer}
            availableQuota={available}
            transferring={transferring}
          />
        </div>
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}
