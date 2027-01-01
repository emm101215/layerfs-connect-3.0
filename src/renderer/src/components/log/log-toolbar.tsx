import { RotateCw, Search, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useI18n } from '@/i18n'

import { logCategoryLabel } from './log-model'
import { DEFAULT_LOG_FILTERS, LOG_CATEGORIES, type LogCategory, type LogFilters, type LogProjectOption, type LogSortOrder, type LogTimeRange } from './types'

interface LogToolbarProps {
  filters: LogFilters
  projects: LogProjectOption[]
  projectLocked: boolean
  loading: boolean
  onChange: (patch: Partial<LogFilters>) => void
  onRefresh: () => void
  onReset: () => void
}

export function LogToolbar({ filters, projects, projectLocked, loading, onChange, onRefresh, onReset }: LogToolbarProps) {
  const { t } = useI18n()
  const filtered = filters.search !== DEFAULT_LOG_FILTERS.search
    || filters.timeRange !== DEFAULT_LOG_FILTERS.timeRange
    || filters.category !== DEFAULT_LOG_FILTERS.category
    || filters.sort !== DEFAULT_LOG_FILTERS.sort
    || (!projectLocked && filters.project !== DEFAULT_LOG_FILTERS.project)

  return (
    <Card size="sm" className="py-0">
      <CardContent className="flex min-w-0 flex-wrap items-center gap-2.5 p-3">
        <div className="relative min-w-52 flex-1 basis-64">
          <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label={t('Search LayerFS Log')}
            placeholder={t('Search operations, projects, Sessions, Branches, Commits…')}
            value={filters.search}
            onChange={(event) => onChange({ search: event.target.value })}
            className="pl-8 text-sm"
          />
        </div>

        <Select value={filters.project} onValueChange={(project) => onChange({ project })} disabled={projectLocked}>
          <SelectTrigger size="sm" aria-label={t('Log project filter')} className="w-auto min-w-36 max-w-64 text-sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {!projectLocked && <SelectItem value="all">{t('All projects')}</SelectItem>}
              {projects.map((project) => <SelectItem key={project.value} value={project.value}>{project.label}</SelectItem>)}
            </SelectGroup>
          </SelectContent>
        </Select>

        <Select value={filters.timeRange} onValueChange={(timeRange) => onChange({ timeRange: timeRange as LogTimeRange })}>
          <SelectTrigger size="sm" aria-label={t('Log time range')} className="w-auto min-w-32 text-sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value="all">{t('All time')}</SelectItem>
              <SelectItem value="24h">{t('Last 24 hours')}</SelectItem>
              <SelectItem value="7d">{t('Last 7 days')}</SelectItem>
              <SelectItem value="30d">{t('Last 30 days')}</SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>

        <Select value={filters.category} onValueChange={(category) => onChange({ category: category as LogCategory | 'all' })}>
          <SelectTrigger size="sm" aria-label={t('Log event type')} className="w-auto min-w-32 text-sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value="all">{t('All event types')}</SelectItem>
              {LOG_CATEGORIES.map((category) => <SelectItem key={category} value={category}>{t(logCategoryLabel(category))}</SelectItem>)}
            </SelectGroup>
          </SelectContent>
        </Select>

        <Select value={filters.sort} onValueChange={(sort) => onChange({ sort: sort as LogSortOrder })}>
          <SelectTrigger size="sm" aria-label={t('Log sort order')} className="w-auto min-w-32 text-sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value="newest">{t('Newest first')}</SelectItem>
              <SelectItem value="oldest">{t('Oldest first')}</SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>

        {filtered && (
          <Button type="button" variant="ghost" size="sm" onClick={onReset}>
            <X data-icon="inline-start" />{t('Reset filters')}
          </Button>
        )}
        <Button type="button" variant="outline" size="sm" disabled={loading} onClick={onRefresh}>
          <RotateCw data-icon="inline-start" className={loading ? 'animate-spin motion-reduce:animate-none' : ''} />
          {t('Refresh')}
        </Button>
      </CardContent>
    </Card>
  )
}
