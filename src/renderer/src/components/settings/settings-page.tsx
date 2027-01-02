import { CheckCircle, LinkOff } from '@/components/icons'

import { PageHeader } from '@/components/motion/page-header'
import { HostNotice, LoadError, Loading } from '@/components/projects/states'
import { StatusWord } from '@/components/shared/status-word'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { host } from '@/host/client'
import { useHostQuery } from '@/host/use-host'
import { useI18n, type Locale } from '@/i18n'

const LANGUAGES: { value: Locale; label: string }[] = [
  { value: 'zh-CN', label: '简体中文' },
  { value: 'en', label: 'English' },
]

export function SettingsPage({ back }: { back?: { label: string; onBack: () => void } }) {
  const { t, locale, setLocale } = useI18n()
  const status = useHostQuery(() => host.status(), [])
  const info = status.data
  const cliAvailable = Boolean(info?.settings.cli)

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
      <PageHeader sticky className="page-header-solid" size="lg" width="max-w-none" title={t('Settings')} back={back} />
      <div className="w-full min-w-0 flex-1">
        <div className="mx-auto flex w-full min-w-0 max-w-none flex-col gap-8 px-8 pt-1 pb-12 @min-[56rem]/workspace:px-12">
          <HostNotice shown={!!info} />
          <Card className="max-w-3xl">
            <CardHeader className="pb-4">
              <CardTitle className="row-span-2 self-center">{t('Language')}</CardTitle>
              <CardAction>
                <Select value={locale} onValueChange={(value) => setLocale(value as Locale)}>
                  <SelectTrigger className="w-44" aria-label={t('Interface language')} data-testid="language-switcher">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {LANGUAGES.map((language) => (
                        <SelectItem key={language.value} value={language.value} lang={language.value}>{language.label}</SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </CardAction>
            </CardHeader>
          </Card>
          <Card className="max-w-3xl">
            <CardHeader className="pb-4">
              <CardTitle>{t('LayerFS runtime')}</CardTitle>
              {info ? (
                <CardAction>
                  {cliAvailable ? (
                    <StatusWord tone="success" icon={CheckCircle}>{t('Available')}</StatusWord>
                  ) : (
                    <StatusWord tone="warning" icon={LinkOff}>{t('Unavailable')}</StatusWord>
                  )}
                </CardAction>
              ) : null}
            </CardHeader>
            <CardContent>
                {status.error && !info ? (
                  <LoadError error={status.error} what={t('LayerFS runtime')} onRetry={status.reload} retrying={status.loading} />
                ) : !info ? (
                  <Loading label={t('Loading…')} />
                ) : (
                  <>
                    {status.error && (
                      <LoadError error={status.error} what={t('LayerFS runtime')} onRetry={status.reload} retrying={status.loading} className="mb-4" />
                    )}
                    <dl className="grid min-w-0 grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
                      <Fact label={t('LayerFS version')}>
                        <span className="font-mono text-sm">{info.layerfs ?? '—'}</span>
                      </Fact>
                      <Fact label={t('Stores')}>
                        <span className="font-sans text-sm tabular-nums">{info.stores}</span>
                      </Fact>
                      <Fact label={t('LayerFS CLI')}>
                        {info.settings.cli
                          ? <span className="block font-mono text-sm break-all" title={info.settings.cli}>{info.settings.cli}</span>
                          : <span className="font-sans text-sm text-muted-foreground">{t('Unavailable')}</span>}
                      </Fact>
                      <Fact label={t('LayerFS home')}>
                        <span className="block font-mono text-sm break-all" title={info.settings.home}>{info.settings.home}</span>
                      </Fact>
                      <Fact label={t('State directory')}>
                        <span className="block font-mono text-sm break-all" title={info.settings.state}>{info.settings.state}</span>
                      </Fact>
                      {info.daemon && (
                        <Fact label={t('Native daemon')}>
                          <span className="font-sans text-sm">{info.daemon.recorded ? t('Recorded') : t('Not recorded')}</span>
                        </Fact>
                      )}
                    </dl>
                  </>
                )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="mb-1 font-sans text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 font-sans">{children}</dd>
    </div>
  )
}
