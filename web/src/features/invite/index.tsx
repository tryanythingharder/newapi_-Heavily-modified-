import { Wallet } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  ConsoleHead,
  ConsolePage,
  MagnetPin,
} from '@/components/console-fridge'
import { CopyButton } from '@/components/copy-button'
import { SectionPageLayout } from '@/components/layout'
import { Button } from '@/components/ui/button'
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
import {
  getAffiliateRebates,
  getSelf,
  type AffiliateRebateItem,
} from '@/lib/api'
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
      const [self, rebateRes] = await Promise.all([
        getSelf(),
        getAffiliateRebates(),
      ])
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

  const steps = [
    t('Share your invite link; new users register through it.'),
    t(
      'When an invited user tops up with a redemption code for the first time, you earn a percentage of the code value.'
    ),
    t(
      'The rebate is held for 48 hours and then credited to your invitation quota automatically.'
    ),
    t('Transfer invitation quota to your balance and use it for API calls.'),
  ]
  const stepPins = ['#ff4f1f', '#2558d9', '#178a4e', '#ffd23f']

  return (
    <SectionPageLayout>
      <SectionPageLayout.Content>
        <ConsolePage>
          <ConsoleHead
            no='05'
            kicker={t('Invite & earn')}
            title={
              <>
                {t('Invite Rebates')}
                <em>.</em>
              </>
            }
            sub={t(
              'Invite friends to sign up. When they top up with a redemption code for the first time, you earn a rebate.'
            )}
          />

          {loading ? (
            <div className='grid gap-4 lg:grid-cols-[1.22fr_1fr]'>
              <Skeleton className='h-48 rounded-2xl' />
              <Skeleton className='h-48 rounded-2xl' />
            </div>
          ) : (
            <>
              <div className='grid gap-4 lg:grid-cols-[1.22fr_1fr] lg:items-stretch'>
                {/* Left: E-KOOL Signal-Orange Referral Pass */}
                <div className='cd-orange-block' data-wm='5%'>
                  <div className='flex items-center justify-between gap-2 font-mono text-[10.5px] tracking-wider uppercase opacity-90'>
                    <span>{t('Your invite link')}</span>
                    <span className='rounded-full bg-black/22 px-2.5 py-0.5 text-[10px]'>
                      {t('Invited Users')} · {user?.aff_count ?? 0}
                    </span>
                  </div>

                  <div className='mt-4'>
                    <div className='flex items-center justify-between gap-2 rounded-xl bg-black/22 px-3.5 py-2.5 font-mono text-xs'>
                      <span className='truncate'>{affiliateLink}</span>
                      <CopyButton
                        value={affiliateLink}
                        variant='default'
                        size='sm'
                        tooltip={t('Copy referral link')}
                        aria-label={t('Copy referral link')}
                        className='h-7 bg-white px-2.5 text-[#0a0a0a] hover:bg-[#141413] hover:text-white'
                      />
                    </div>
                  </div>

                  <div className='mt-4 flex items-center justify-between border-t border-white/25 pt-3'>
                    <span className='font-mono text-xs'>
                      {t('Invitation code')}:{' '}
                      <b className='tracking-wider'>{user?.aff_code || '—'}</b>
                    </span>
                    <span
                      className='font-mono text-2xl leading-none'
                      aria-hidden='true'
                    >
                      ↗
                    </span>
                  </div>
                </div>

                {/* Right: Plume Matte Obsidian Affiliate Summary */}
                <div className='cd-obsidian flex flex-col justify-between p-5'>
                  <div className='flex items-center justify-between font-mono text-[10px] tracking-wider text-[#f4f1ea]/55 uppercase'>
                    <span>AFFILIATE SUMMARY</span>
                    <span className='inline-flex items-center gap-1.5 text-[#5ee39a]'>
                      <span>{t('Settling')}</span>
                      <span className='tabular-nums'>
                        {formatQuota(pendingQuota)}
                      </span>
                    </span>
                  </div>

                  <div className='mt-3 grid grid-cols-2 gap-4'>
                    <div>
                      <span className='font-mono text-[10px] text-[#f4f1ea]/55'>
                        {t('Available')}
                      </span>
                      <div className='mt-1 font-mono text-[38px] leading-none font-bold text-[#5ee39a] tabular-nums'>
                        {formatQuota(available)}
                      </div>
                    </div>
                    <div>
                      <span className='font-mono text-[10px] text-[#f4f1ea]/55'>
                        {t('Total Rebates')} · {user?.aff_count ?? 0}
                      </span>
                      <div className='mt-1 font-mono text-[38px] leading-none font-bold text-[#f4f1ea] tabular-nums'>
                        {formatQuota(user?.aff_history_quota ?? 0)}
                      </div>
                    </div>
                  </div>

                  <Button
                    className='mt-4 h-10 w-full'
                    onClick={() => setTransferOpen(true)}
                    disabled={available <= 0}
                  >
                    <Wallet data-icon='inline-start' />
                    {t('Transfer to Balance')}
                  </Button>
                </div>
              </div>

              <section className='flex flex-col gap-4'>
                <h2 className='fxc-label'>{t('How it works')}</h2>
                <ol className='grid gap-5 pt-3 sm:grid-cols-2 xl:grid-cols-4'>
                  {steps.map((step, index) => (
                    <li
                      key={step}
                      className='fxc-paper fxc-step px-5 pt-6 pb-5'
                    >
                      <MagnetPin color={stepPins[index]} />
                      <span className='fxc-step-no'>
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <p className='mt-2 text-sm leading-relaxed'>{step}</p>
                    </li>
                  ))}
                </ol>
              </section>

              <section className='flex flex-col gap-4'>
                <h2 className='fxc-label'>{t('Rebate details')}</h2>
                <div className='fxc-paper overflow-hidden'>
                  {rebates.length === 0 ? (
                    <div className='fxc-empty'>
                      <span className='fxc-empty-title'>
                        {t('Nothing here yet')}
                      </span>
                      <p className='text-muted-foreground text-sm'>
                        {t('No rebates yet. Share your link to get started.')}
                      </p>
                    </div>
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
                            <TableCell className='font-medium'>
                              {item.invitee}
                            </TableCell>
                            <TableCell className='tabular-nums'>
                              {formatQuota(item.base_quota)}
                            </TableCell>
                            <TableCell className='tabular-nums'>
                              {item.rate}%
                            </TableCell>
                            <TableCell className='font-semibold tabular-nums'>
                              +{formatQuota(item.rebate_quota)}
                            </TableCell>
                            <TableCell>
                              <RebateStatus status={item.status} />
                            </TableCell>
                            <TableCell className='text-muted-foreground text-xs'>
                              {new Date(
                                item.created_time * 1000
                              ).toLocaleString()}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </div>
              </section>
            </>
          )}

          <TransferDialog
            open={transferOpen}
            onOpenChange={setTransferOpen}
            onConfirm={handleTransfer}
            availableQuota={available}
            transferring={transferring}
          />
        </ConsolePage>
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}

/** Settlement state of one rebate as a small sticker tag. */
function RebateStatus(props: { status: number }) {
  const { t } = useTranslation()
  if (props.status === 2) {
    return (
      <span className='fxc-tag' data-tone='mint'>
        {t('Credited')}
      </span>
    )
  }
  if (props.status === 3) {
    return <span className='fxc-tag'>{t('Canceled')}</span>
  }
  return (
    <span className='fxc-tag' data-tone='yellow'>
      {t('Settling')}
    </span>
  )
}
