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
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, type Resolver } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { z } from 'zod'

import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'

import {
  SettingsForm,
  SettingsSwitchContent,
  SettingsSwitchItem,
} from '../components/settings-form-layout'
import { SettingsPageFormActions } from '../components/settings-page-context'
import { SettingsSection } from '../components/settings-section'
import { useUpdateOption } from '../hooks/use-update-option'

const schema = z.object({
  enabled: z.boolean(),
  minRewardAmount: z.coerce.number().min(0),
  maxRewardAmount: z.coerce.number().min(0),
  minTopupAmount: z.coerce.number().min(0),
  minDailyConsumeAmount: z.coerce.number().min(0),
  streakBonusEnabled: z.boolean(),
  streakBonusDays: z.coerce.number().int().min(1),
  streakBonusAmount: z.coerce.number().min(0),
  groupClaimEnabled: z.boolean(),
  groupClaimMinTopup: z.coerce.number().min(0),
  groupClaimMinConsume: z.coerce.number().min(0),
  groupClaimTargetGroup: z.string(),
})

type Values = z.infer<typeof schema>

export function CheckinSettingsSection({
  defaultValues,
  groupRatio,
}: {
  defaultValues: {
    enabled: boolean
    minRewardAmount: number
    maxRewardAmount: number
    minTopupAmount: number
    minDailyConsumeAmount: number
    streakBonusEnabled: boolean
    streakBonusDays: number
    streakBonusAmount: number
    groupClaimEnabled: boolean
    groupClaimMinTopup: number
    groupClaimMinConsume?: number
    groupClaimTargetGroup: string
  }
  /** Raw JSON of group ratios, used to populate the target group dropdown */
  groupRatio?: string
}) {
  const { t } = useTranslation()
  const updateOption = useUpdateOption()

  const groupOptions = (() => {
    if (!groupRatio) return [] as string[]
    try {
      const parsed = JSON.parse(groupRatio)
      if (parsed && typeof parsed === 'object') {
        return Object.keys(parsed).sort()
      }
    } catch {
      // ignore malformed option payloads
    }
    return [] as string[]
  })()

  const form = useForm<Values>({
    resolver: zodResolver(schema) as unknown as Resolver<Values>,
    defaultValues: {
      enabled: defaultValues.enabled,
      minRewardAmount: defaultValues.minRewardAmount ?? 0.1,
      maxRewardAmount: defaultValues.maxRewardAmount ?? 0.5,
      minTopupAmount: defaultValues.minTopupAmount ?? 10,
      minDailyConsumeAmount: defaultValues.minDailyConsumeAmount ?? 3,
      streakBonusEnabled: defaultValues.streakBonusEnabled ?? false,
      streakBonusDays: defaultValues.streakBonusDays ?? 3,
      streakBonusAmount: defaultValues.streakBonusAmount ?? 0.1,
      groupClaimEnabled: defaultValues.groupClaimEnabled ?? false,
      groupClaimMinTopup: defaultValues.groupClaimMinTopup ?? 100,
      groupClaimMinConsume: defaultValues.groupClaimMinConsume ?? 0,
      groupClaimTargetGroup: defaultValues.groupClaimTargetGroup ?? '',
    },
  })

  const { isDirty, isSubmitting } = form.formState
  const enabled = form.watch('enabled')
  const streakBonusEnabled = form.watch('streakBonusEnabled')
  const groupClaimEnabled = form.watch('groupClaimEnabled')

  async function onSubmit(values: Values) {
    const updates: Array<{ key: string; value: string }> = []

    const push = (
      key: string,
      value: string | number | boolean,
      current: string | number | boolean
    ) => {
      if (value !== current) {
        updates.push({ key, value: String(value) })
      }
    }

    push('checkin_setting.enabled', values.enabled, defaultValues.enabled)
    push(
      'checkin_setting.min_reward_amount',
      values.minRewardAmount,
      defaultValues.minRewardAmount
    )
    push(
      'checkin_setting.max_reward_amount',
      values.maxRewardAmount,
      defaultValues.maxRewardAmount
    )
    push(
      'checkin_setting.min_topup_amount',
      values.minTopupAmount,
      defaultValues.minTopupAmount
    )
    push(
      'checkin_setting.min_daily_consume_amount',
      values.minDailyConsumeAmount,
      defaultValues.minDailyConsumeAmount
    )
    push(
      'checkin_setting.streak_bonus_enabled',
      values.streakBonusEnabled,
      defaultValues.streakBonusEnabled
    )
    push(
      'checkin_setting.streak_bonus_days',
      values.streakBonusDays,
      defaultValues.streakBonusDays
    )
    push(
      'checkin_setting.streak_bonus_amount',
      values.streakBonusAmount,
      defaultValues.streakBonusAmount
    )
    push(
      'checkin_setting.group_claim_enabled',
      values.groupClaimEnabled,
      defaultValues.groupClaimEnabled
    )
    push(
      'checkin_setting.group_claim_min_topup_amount',
      values.groupClaimMinTopup,
      defaultValues.groupClaimMinTopup
    )
    push(
      'checkin_setting.group_claim_min_consume_amount',
      values.groupClaimMinConsume,
      defaultValues.groupClaimMinConsume ?? 0
    )
    push(
      'checkin_setting.group_claim_target_group',
      values.groupClaimTargetGroup,
      defaultValues.groupClaimTargetGroup
    )

    if (updates.length === 0) {
      toast.info(t('No changes to save'))
      return
    }

    for (const update of updates) {
      await updateOption.mutateAsync(update)
    }

    form.reset(values)
  }

  return (
    <SettingsSection title={t('Check-in Settings')}>
      <Form {...form}>
        <SettingsForm onSubmit={form.handleSubmit(onSubmit)} autoComplete='off'>
          <SettingsPageFormActions
            onSave={form.handleSubmit(onSubmit)}
            isSaving={updateOption.isPending || isSubmitting}
            isSaveDisabled={!isDirty}
            saveLabel='Save check-in settings'
          />
          <FormField
            control={form.control}
            name='enabled'
            render={({ field }) => (
              <SettingsSwitchItem>
                <SettingsSwitchContent>
                  <FormLabel>{t('Enable check-in feature')}</FormLabel>
                  <FormDescription>
                    {t(
                      'Allow users to check in daily for random quota rewards'
                    )}
                  </FormDescription>
                </SettingsSwitchContent>
                <FormControl>
                  <Switch
                    checked={field.value}
                    onCheckedChange={field.onChange}
                    disabled={updateOption.isPending || isSubmitting}
                  />
                </FormControl>
              </SettingsSwitchItem>
            )}
          />

          {enabled && (
            <div className='grid gap-6 sm:grid-cols-2'>
              <FormField
                control={form.control}
                name='minRewardAmount'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Minimum check-in reward')}</FormLabel>
                    <FormControl>
                      <Input
                        type='number'
                        min={0}
                        step='0.01'
                        placeholder={t('0.1')}
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      {t('Minimum reward per check-in, in CNY')}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name='maxRewardAmount'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Maximum check-in reward')}</FormLabel>
                    <FormControl>
                      <Input
                        type='number'
                        min={0}
                        step='0.01'
                        placeholder={t('0.5')}
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      {t('Maximum reward per check-in, in CNY')}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name='minTopupAmount'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Check-in top-up threshold')}</FormLabel>
                    <FormControl>
                      <Input
                        type='number'
                        min={0}
                        step='0.01'
                        placeholder={t('10')}
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      {t(
                        'Cumulative top-up in CNY required before check-in. 0 disables this gate.'
                      )}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name='minDailyConsumeAmount'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      {t('Check-in daily consumption threshold')}
                    </FormLabel>
                    <FormControl>
                      <Input
                        type='number'
                        min={0}
                        step='0.01'
                        placeholder={t('3')}
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      {t(
                        'Consumption in CNY required today before check-in. 0 disables this gate.'
                      )}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
          )}

          <FormField
            control={form.control}
            name='streakBonusEnabled'
            render={({ field }) => (
              <SettingsSwitchItem>
                <SettingsSwitchContent>
                  <FormLabel>
                    {t('Enable consecutive check-in bonus')}
                  </FormLabel>
                  <FormDescription>
                    {t(
                      'Add a fixed extra reward for every day once the streak reaches the threshold'
                    )}
                  </FormDescription>
                </SettingsSwitchContent>
                <FormControl>
                  <Switch
                    checked={field.value}
                    onCheckedChange={field.onChange}
                    disabled={updateOption.isPending || isSubmitting}
                  />
                </FormControl>
              </SettingsSwitchItem>
            )}
          />

          {streakBonusEnabled && (
            <div className='grid gap-6 sm:grid-cols-2'>
              <FormField
                control={form.control}
                name='streakBonusDays'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Consecutive days threshold')}</FormLabel>
                    <FormControl>
                      <Input
                        type='number'
                        min={1}
                        step='1'
                        placeholder={t('3')}
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      {t('Extra reward starts from this consecutive day')}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name='streakBonusAmount'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Extra reward per day')}</FormLabel>
                    <FormControl>
                      <Input
                        type='number'
                        min={0}
                        step='0.01'
                        placeholder={t('0.1')}
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      {t(
                        'Extra reward added on top of the random reward, in CNY'
                      )}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
          )}

          <FormField
            control={form.control}
            name='groupClaimEnabled'
            render={({ field }) => (
              <SettingsSwitchItem>
                <SettingsSwitchContent>
                  <FormLabel>{t('Enable special group claim')}</FormLabel>
                  <FormDescription>
                    {t(
                      'Allow eligible users to claim a fixed group with special ratios'
                    )}
                  </FormDescription>
                </SettingsSwitchContent>
                <FormControl>
                  <Switch
                    checked={field.value}
                    onCheckedChange={field.onChange}
                    disabled={updateOption.isPending || isSubmitting}
                  />
                </FormControl>
              </SettingsSwitchItem>
            )}
          />

          {groupClaimEnabled && (
            <div className='grid gap-6 sm:grid-cols-3'>
              <FormField
                control={form.control}
                name='groupClaimMinTopup'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Special group top-up threshold')}</FormLabel>
                    <FormControl>
                      <Input
                        type='number'
                        min={0}
                        step='0.01'
                        placeholder={t('100')}
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      {t(
                        'Cumulative top-up in CNY required to claim the group.'
                      )}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name='groupClaimMinConsume'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      {t('Special group consumption threshold')}
                    </FormLabel>
                    <FormControl>
                      <Input
                        type='number'
                        min={0}
                        step='0.01'
                        placeholder='0'
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      {t(
                        'Cumulative consumption in CNY required to claim the group (0 = no limit).'
                      )}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name='groupClaimTargetGroup'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Target group')}</FormLabel>
                    <Select
                      items={[
                        { value: '', label: t('Not configured') },
                        ...groupOptions.map((g) => ({ value: g, label: g })),
                      ]}
                      onValueChange={(value) => field.onChange(value ?? '')}
                      value={field.value}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent alignItemWithTrigger={false}>
                        <SelectGroup>
                          <SelectItem value=''>
                            {t('Not configured')}
                          </SelectItem>
                          {groupOptions.map((g) => (
                            <SelectItem key={g} value={g}>
                              {g}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                    <FormDescription>
                      {t(
                        'Group granted after claiming. Must exist in group ratios.'
                      )}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
          )}
        </SettingsForm>
      </Form>
    </SettingsSection>
  )
}
