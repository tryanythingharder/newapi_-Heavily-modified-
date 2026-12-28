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
import { useEffect, useMemo } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import * as z from 'zod'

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
import { Switch } from '@/components/ui/switch'

import {
  SettingsControlChildren,
  SettingsForm,
  SettingsSwitchContent,
  SettingsControlGroup,
  SettingsSwitchItem,
} from '../components/settings-form-layout'
import { SettingsPageFormActions } from '../components/settings-page-context'
import { SettingsSection } from '../components/settings-section'
import { useUpdateOption } from '../hooks/use-update-option'
import {
  HEADER_NAV_DEFAULT,
  type HeaderNavModulesConfig,
  serializeHeaderNavModules,
} from './config'

const headerNavSchema = z.object({
  home: z.boolean(),
  console: z.boolean(),
  pricingEnabled: z.boolean(),
  pricingRequireAuth: z.boolean(),
  rankingsEnabled: z.boolean(),
  rankingsRequireAuth: z.boolean(),
  imagePlaygroundEnabled: z.boolean(),
  imagePlaygroundRequireAuth: z.boolean(),
  canvasEnabled: z.boolean(),
  canvasUrl: z
    .string()
    .trim()
    .refine((value) => value === '' || /^https?:\/\/[^\s/]+/i.test(value), {
      message: 'Enter a full http:// or https:// address',
    }),
  detectionEnabled: z.boolean(),
  detectionRequireAuth: z.boolean(),
  docs: z.boolean(),
  about: z.boolean(),
})

type HeaderNavFormValues = z.infer<typeof headerNavSchema>
type HeaderNavSwitchKey = Exclude<keyof HeaderNavFormValues, 'canvasUrl'>

type HeaderNavigationSectionProps = {
  config: HeaderNavModulesConfig
  initialSerialized: string
}

const toFormValues = (config: HeaderNavModulesConfig): HeaderNavFormValues => ({
  home:
    config.home === undefined ? HEADER_NAV_DEFAULT.home : Boolean(config.home),
  console:
    config.console === undefined
      ? HEADER_NAV_DEFAULT.console
      : Boolean(config.console),
  pricingEnabled:
    config.pricing?.enabled === undefined
      ? HEADER_NAV_DEFAULT.pricing.enabled
      : Boolean(config.pricing.enabled),
  pricingRequireAuth:
    config.pricing?.requireAuth === undefined
      ? HEADER_NAV_DEFAULT.pricing.requireAuth
      : Boolean(config.pricing.requireAuth),
  rankingsEnabled:
    config.rankings?.enabled === undefined
      ? HEADER_NAV_DEFAULT.rankings.enabled
      : Boolean(config.rankings.enabled),
  rankingsRequireAuth:
    config.rankings?.requireAuth === undefined
      ? HEADER_NAV_DEFAULT.rankings.requireAuth
      : Boolean(config.rankings.requireAuth),
  imagePlaygroundEnabled:
    config.imagePlayground?.enabled === undefined
      ? HEADER_NAV_DEFAULT.imagePlayground.enabled
      : Boolean(config.imagePlayground.enabled),
  imagePlaygroundRequireAuth:
    config.imagePlayground?.requireAuth === undefined
      ? HEADER_NAV_DEFAULT.imagePlayground.requireAuth
      : Boolean(config.imagePlayground.requireAuth),
  canvasEnabled:
    config.canvas?.enabled === undefined
      ? HEADER_NAV_DEFAULT.canvas.enabled
      : Boolean(config.canvas.enabled),
  canvasUrl: config.canvas?.url ?? HEADER_NAV_DEFAULT.canvas.url,
  detectionEnabled:
    config.detection?.enabled === undefined
      ? HEADER_NAV_DEFAULT.detection.enabled
      : Boolean(config.detection.enabled),
  detectionRequireAuth:
    config.detection?.requireAuth === undefined
      ? HEADER_NAV_DEFAULT.detection.requireAuth
      : Boolean(config.detection.requireAuth),
  docs:
    config.docs === undefined ? HEADER_NAV_DEFAULT.docs : Boolean(config.docs),
  about:
    config.about === undefined
      ? HEADER_NAV_DEFAULT.about
      : Boolean(config.about),
})

export function HeaderNavigationSection({
  config,
  initialSerialized,
}: HeaderNavigationSectionProps) {
  const { t } = useTranslation()
  const updateOption = useUpdateOption()
  const formDefaults = useMemo(() => toFormValues(config), [config])

  const form = useForm<HeaderNavFormValues>({
    resolver: zodResolver(headerNavSchema),
    defaultValues: formDefaults,
  })

  useEffect(() => {
    form.reset(formDefaults)
  }, [formDefaults, form])

  const onSubmit = async (values: HeaderNavFormValues) => {
    const payload: HeaderNavModulesConfig = {
      ...config,
      home: values.home,
      console: values.console,
      docs: values.docs,
      about: values.about,
      pricing: {
        ...(config.pricing ?? HEADER_NAV_DEFAULT.pricing),
        enabled: values.pricingEnabled,
        requireAuth: values.pricingRequireAuth,
      },
      rankings: {
        ...(config.rankings ?? HEADER_NAV_DEFAULT.rankings),
        enabled: values.rankingsEnabled,
        requireAuth: values.rankingsRequireAuth,
      },
      imagePlayground: {
        ...(config.imagePlayground ?? HEADER_NAV_DEFAULT.imagePlayground),
        enabled: values.imagePlaygroundEnabled,
        requireAuth: values.imagePlaygroundRequireAuth,
      },
      canvas: {
        enabled: values.canvasEnabled,
        url: values.canvasUrl.trim(),
      },
      detection: {
        ...(config.detection ?? HEADER_NAV_DEFAULT.detection),
        enabled: values.detectionEnabled,
        requireAuth: values.detectionRequireAuth,
      },
    }

    const serialized = serializeHeaderNavModules(payload)
    if (serialized === initialSerialized) {
      return
    }

    await updateOption.mutateAsync({
      key: 'HeaderNavModules',
      value: serialized,
    })
  }

  const resetToDefault = () => {
    form.reset(toFormValues(HEADER_NAV_DEFAULT))
  }

  const simpleModules: Array<{
    key: HeaderNavSwitchKey
    title: string
    description: string
  }> = [
    {
      key: 'home',
      title: t('Home'),
      description: t('Landing page with system overview.'),
    },
    {
      key: 'console',
      title: t('Console'),
      description: t('User dashboard and quota controls.'),
    },
    {
      key: 'docs',
      title: t('Docs'),
      description: t('Documentation or external knowledge base.'),
    },
    {
      key: 'about',
      title: t('About'),
      description: t('Static page describing the platform.'),
    },
  ]

  const accessModules: Array<{
    enabledKey: HeaderNavSwitchKey
    requireAuthKey: HeaderNavSwitchKey
    requireAuthDependsOn:
      | 'pricingEnabled'
      | 'rankingsEnabled'
      | 'imagePlaygroundEnabled'
      | 'detectionEnabled'
    title: string
    description: string
    requireAuthTitle: string
    requireAuthDescription: string
  }> = [
    {
      enabledKey: 'pricingEnabled',
      requireAuthKey: 'pricingRequireAuth',
      requireAuthDependsOn: 'pricingEnabled',
      title: t('Model Square'),
      description: t('Public model catalog and pricing page.'),
      requireAuthTitle: t('Require login to view models'),
      requireAuthDescription: t(
        'Visitors must authenticate before accessing the pricing directory.'
      ),
    },
    {
      enabledKey: 'rankingsEnabled',
      requireAuthKey: 'rankingsRequireAuth',
      requireAuthDependsOn: 'rankingsEnabled',
      title: t('Rankings'),
      description: t('Public rankings page based on live usage data.'),
      requireAuthTitle: t('Require login to view rankings'),
      requireAuthDescription: t(
        'Visitors must authenticate before accessing the rankings page.'
      ),
    },
    {
      enabledKey: 'imagePlaygroundEnabled',
      requireAuthKey: 'imagePlaygroundRequireAuth',
      requireAuthDependsOn: 'imagePlaygroundEnabled',
      title: t('Image Playground'),
      description: t('Embedded image generation and editing playground.'),
      requireAuthTitle: t('Require login to use the image playground'),
      requireAuthDescription: t(
        'Visitors must authenticate before accessing the image playground.'
      ),
    },
    {
      enabledKey: 'detectionEnabled',
      requireAuthKey: 'detectionRequireAuth',
      requireAuthDependsOn: 'detectionEnabled',
      title: t('Degradation Check'),
      description: t('Degradation check results overview page.'),
      requireAuthTitle: t('Require login to view degradation checks'),
      requireAuthDescription: t(
        'Visitors must authenticate before accessing the degradation check page.'
      ),
    },
  ]

  return (
    <SettingsSection title={t('Header navigation')}>
      <Form {...form}>
        <SettingsForm onSubmit={form.handleSubmit(onSubmit)}>
          <SettingsPageFormActions
            onSave={form.handleSubmit(onSubmit)}
            onReset={resetToDefault}
            isSaving={updateOption.isPending}
            resetLabel='Reset to default'
            saveLabel='Save navigation'
          />
          <div className='grid gap-4 md:grid-cols-2'>
            {simpleModules.map((module) => (
              <FormField
                key={module.key}
                control={form.control}
                name={module.key}
                render={({ field }) => (
                  <SettingsSwitchItem>
                    <SettingsSwitchContent>
                      <FormLabel>{module.title}</FormLabel>
                      <FormDescription>{module.description}</FormDescription>
                    </SettingsSwitchContent>
                    <FormControl>
                      <Switch
                        checked={field.value}
                        onCheckedChange={field.onChange}
                      />
                    </FormControl>
                    <FormMessage />
                  </SettingsSwitchItem>
                )}
              />
            ))}
          </div>

          <div className='grid gap-4 lg:grid-cols-2'>
            {accessModules.map((module) => (
              <SettingsControlGroup key={module.enabledKey}>
                <FormField
                  control={form.control}
                  name={module.enabledKey}
                  render={({ field }) => (
                    <SettingsSwitchItem>
                      <SettingsSwitchContent>
                        <FormLabel>{module.title}</FormLabel>
                        <FormDescription>{module.description}</FormDescription>
                      </SettingsSwitchContent>
                      <FormControl>
                        <Switch
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                      <FormMessage />
                    </SettingsSwitchItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name={module.requireAuthKey}
                  render={({ field }) => (
                    <SettingsControlChildren>
                      <SettingsSwitchItem className='py-2'>
                        <SettingsSwitchContent>
                          <FormLabel>{module.requireAuthTitle}</FormLabel>
                          <FormDescription>
                            {module.requireAuthDescription}
                          </FormDescription>
                        </SettingsSwitchContent>
                        <FormControl>
                          <Switch
                            checked={field.value}
                            onCheckedChange={field.onChange}
                            disabled={!form.watch(module.requireAuthDependsOn)}
                          />
                        </FormControl>
                        <FormMessage />
                      </SettingsSwitchItem>
                    </SettingsControlChildren>
                  )}
                />
              </SettingsControlGroup>
            ))}

            <SettingsControlGroup>
              <FormField
                control={form.control}
                name='canvasEnabled'
                render={({ field }) => (
                  <SettingsSwitchItem>
                    <SettingsSwitchContent>
                      <FormLabel>{t('Canvas')}</FormLabel>
                      <FormDescription>
                        {t(
                          'Link to the canvas site in the header and sidebar. Opens in the same tab.'
                        )}
                      </FormDescription>
                    </SettingsSwitchContent>
                    <FormControl>
                      <Switch
                        checked={field.value}
                        onCheckedChange={field.onChange}
                      />
                    </FormControl>
                    <FormMessage />
                  </SettingsSwitchItem>
                )}
              />

              <FormField
                control={form.control}
                name='canvasUrl'
                render={({ field }) => (
                  <SettingsControlChildren>
                    <FormItem className='py-2'>
                      <FormLabel>{t('Canvas site URL')}</FormLabel>
                      <FormControl>
                        <Input
                          type='url'
                          inputMode='url'
                          placeholder='https://canvas.example.com'
                          autoComplete='off'
                          {...field}
                          disabled={!form.watch('canvasEnabled')}
                        />
                      </FormControl>
                      <FormDescription>
                        {t(
                          'Leave empty to hide the entry. Only http:// and https:// addresses are used.'
                        )}
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  </SettingsControlChildren>
                )}
              />
            </SettingsControlGroup>
          </div>
        </SettingsForm>
      </Form>
    </SettingsSection>
  )
}
