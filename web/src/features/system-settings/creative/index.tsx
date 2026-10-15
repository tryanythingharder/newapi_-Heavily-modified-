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
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { useForm, useFormContext } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ErrorState } from '@/components/error-state'
import { SectionPageLayout } from '@/components/layout'
import { LoadingState } from '@/components/loading-state'
import { Button } from '@/components/ui/button'
import {
  Form, FormControl, FormField, FormItem, FormLabel, FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { handleServerError } from '@/lib/handle-server-error'
import { formatNumber } from '@/lib/format'
import { toIntlLocale } from '@/i18n/languages'

import { SettingsCard } from '../components/settings-card'
import { SettingsForm, SettingsSwitchField } from '../components/settings-form-layout'
import { SettingsPageFormActions, SettingsPageProvider } from '../components/settings-page-context'
import {
  getCanvasStorage, measureCanvasStorage, saveCanvasStorage,
  type CanvasStorage, type StorageCapacity,
} from './api'
import {
  formValues, providerIndex, storageForSave, storageFormSchema,
  type StorageFormValues,
} from './storage-form'

const storageKey = ['infinite-canvas', 'storage'] as const

export function CreativeStorageSettings() {
  const { t } = useTranslation()
  const query = useQuery({ queryKey: storageKey, queryFn: getCanvasStorage, retry: false })
  const [actionsContainer, setActionsContainer] = useState<HTMLDivElement | null>(null)

  let body: ReactNode
  if (query.isPending) {
    body = <LoadingState />
  } else if (query.isError) {
    body = <ErrorState title={t('Failed to load settings')} onRetry={() => void query.refetch()} />
  } else if (!query.data.available || !query.data.storage) {
    body = (
      <p className='text-muted-foreground py-8 text-sm'>
        {t('Creative service is not deployed. Storage settings are unavailable.')}
      </p>
    )
  } else {
    const storage = query.data.storage
    body = (
      <StorageEditor
        key={storage.providers.map((provider) => provider.id).join(',')}
        storage={storage}
      />
    )
  }

  return (
    <SettingsPageProvider actionsContainer={actionsContainer}>
      <SectionPageLayout>
        <SectionPageLayout.Title>{t('Creative Services')}</SectionPageLayout.Title>
        <SectionPageLayout.Actions>
          <div ref={setActionsContainer} className='flex flex-wrap gap-2' />
        </SectionPageLayout.Actions>
        <SectionPageLayout.Content>
          <p className='text-muted-foreground mb-4 text-sm'>
            {t('Once enabled, users on this site need no storage configuration of their own.')}
          </p>
          {body}
        </SectionPageLayout.Content>
      </SectionPageLayout>
    </SettingsPageProvider>
  )
}

function StorageEditor(props: { storage: CanvasStorage }) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()
  const activeType = props.storage.providers.find((provider) => provider.enabled)?.type
  const initialType = activeType === 'webdav' ? 'webdav' : 's3'
  const form = useForm<StorageFormValues>({
    resolver: zodResolver(storageFormSchema),
    defaultValues: formValues(props.storage, initialType),
  })
  const selectedType = form.watch('type')
  const [capacity, setCapacity] = useState<StorageCapacity | null>(null)
  const save = useMutation({ mutationFn: saveCanvasStorage, meta: { errorToast: false } })
  const measure = useMutation({ mutationFn: measureCanvasStorage, meta: { errorToast: false } })
  const currentIndex = providerIndex(props.storage, selectedType)

  const onSave = form.handleSubmit(async (values) => {
    try {
      const saved = await save.mutateAsync(storageForSave(props.storage, values))
      // The response is redacted, including any newly entered secret. Reset it
      // immediately; never cache or echo a secret in the UI.
      form.reset(formValues(saved, values.type))
      setCapacity(null)
      queryClient.setQueryData(storageKey, { available: true, storage: saved })
      toast.success(t('Storage settings saved'))
    } catch (error) {
      handleServerError(error)
    }
  })

  const onMeasure = async () => {
    if (currentIndex < 0 || form.formState.isDirty) return
    try {
      setCapacity(await measure.mutateAsync(currentIndex))
      await queryClient.invalidateQueries({ queryKey: storageKey })
    } catch (error) {
      handleServerError(error)
    }
  }

  return (
    <Form {...form}>
      <div className='max-w-4xl space-y-4'>
        <SettingsPageFormActions
          onSave={() => void onSave()}
          isSaving={save.isPending}
          isSaveDisabled={measure.isPending}
        />
        <SettingsCard title={t('Object storage')} description={t('Select one active storage type. Save changes before measuring capacity.')}>
          <SettingsForm onSubmit={(event) => { event.preventDefault(); void onSave() }}>
            <FormField control={form.control} name='type' render={({ field }) => (
              <FormItem data-settings-form-span='full'>
                <FormLabel>{t('Storage type')}</FormLabel>
                <FormControl>
                  <RadioGroup
                    value={field.value}
                    onValueChange={(value) => {
                      if (value !== 's3' && value !== 'webdav') return
                      form.reset(formValues(props.storage, value))
                      setCapacity(null)
                    }}
                    className='flex flex-wrap gap-6'
                  >
                    <div className='flex items-center gap-2'><RadioGroupItem value='s3' id='creative-s3' /><Label htmlFor='creative-s3'>S3/R2</Label></div>
                    <div className='flex items-center gap-2'><RadioGroupItem value='webdav' id='creative-webdav' /><Label htmlFor='creative-webdav'>WebDAV</Label></div>
                  </RadioGroup>
                </FormControl>
              </FormItem>
            )} />
            <StorageInput name='name' label={t('Storage name')} />
            <StorageInput name='endpoint' label={t('Storage endpoint')} placeholder={selectedType === 's3' ? 'https://<account>.r2.cloudflarestorage.com' : 'https://dav.example.com/webdav'} />
            {selectedType === 's3' ? (
              <>
                <StorageInput name='region' label={t('Region')} placeholder='auto' />
                <StorageInput name='bucket' label={t('Bucket')} />
                <StorageInput name='accessKeyId' label='Access Key ID' />
                <StorageInput name='secretAccessKey' label='Secret Access Key' type='password' placeholder={t('Leave blank to keep the saved secret')} />
                <StorageInput name='publicBaseUrl' label={t('Public access URL')} />
              </>
            ) : (
              <>
                <StorageInput name='username' label={t('Username')} />
                <StorageInput name='password' label={t('Password')} type='password' placeholder={t('Leave blank to keep the saved secret')} />
              </>
            )}
            <StorageInput name='pathPrefix' label={selectedType === 's3' ? t('Path prefix') : t('Remote directory')} />
            <FormField control={form.control} name='allowUserProvider' render={({ field }) => (
              <SettingsSwitchField controlId='creative-user-provider' checked={field.value} onCheckedChange={field.onChange} label={t('Allow users to configure their own storage')} />
            )} />
            <FormField control={form.control} name='allowUserGlobalProvider' render={({ field }) => (
              <SettingsSwitchField controlId='creative-global-provider' checked={field.value} onCheckedChange={field.onChange} label={t('Allow users to use global storage')} />
            )} />
            <FormField control={form.control} name='autoSyncAllAssets' render={({ field }) => (
              <SettingsSwitchField controlId='creative-sync-assets' checked={field.value} onCheckedChange={field.onChange} label={t('Auto-sync all assets to cloud storage')} />
            )} />
            <FormField control={form.control} name='capacityCheckEnabled' render={({ field }) => (
              <SettingsSwitchField controlId='creative-capacity-check' checked={field.value} onCheckedChange={field.onChange} label={t('Scheduled capacity check')} />
            )} />
            <StorageInput name='capacityCheckCron' label={t('Capacity check schedule (Cron)')} placeholder='0 */6 * * *' />
            <StorageInput name='capacityLimitBytes' label={t('Capacity limit (bytes)')} type='number' />
            <div className='flex flex-wrap items-center gap-3' data-settings-form-span='full'>
              <Button type='button' variant='outline' disabled={currentIndex < 0 || form.formState.isDirty || measure.isPending || save.isPending} onClick={() => void onMeasure()}>
                {measure.isPending ? t('Checking capacity...') : t('Check capacity')}
              </Button>
              {capacity && (
                <span role='status' className='text-muted-foreground text-sm'>
                  {t('Used capacity: {{bytes}} bytes', { bytes: formatNumber(capacity.bytes, locale) })}
                  {capacity.overLimit ? ` · ${t('Capacity limit reached')}` : ''}
                </span>
              )}
              {form.formState.isDirty && <span className='text-muted-foreground text-xs'>{t('Save changes before measuring capacity.')}</span>}
            </div>
          </SettingsForm>
        </SettingsCard>
      </div>
    </Form>
  )
}

type StorageInputName = 'name' | 'endpoint' | 'region' | 'bucket' | 'accessKeyId' | 'secretAccessKey' | 'publicBaseUrl' | 'pathPrefix' | 'username' | 'password' | 'capacityCheckCron' | 'capacityLimitBytes'

function StorageInput(props: { name: StorageInputName; label: string; placeholder?: string; type?: string }) {
  const { control } = useFormContext<StorageFormValues>()
  return (
    <FormField control={control} name={props.name} render={({ field }) => (
      <FormItem>
        <FormLabel>{props.label}</FormLabel>
        <FormControl>
          <Input
            {...field}
            type={props.type}
            placeholder={props.placeholder}
            autoComplete={props.type === 'password' ? 'new-password' : undefined}
            min={props.type === 'number' ? 1 : undefined}
            value={field.value}
            onChange={props.type === 'number'
              ? (event) => field.onChange(event.target.valueAsNumber)
              : field.onChange}
          />
        </FormControl>
        <FormMessage />
      </FormItem>
    )} />
  )
}
