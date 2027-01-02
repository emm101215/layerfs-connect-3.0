// Projects as plain lines: the name, what is wrong with it if anything is, its newest version,
// its Store and when it last changed. Pressing a line opens the project.
import { type ReactNode, useRef } from 'react'
import type { ProjectSummary } from '@shared/host-api'

import { ArrowsRotate, Clock, HelpCircle, LinkOff, PowerOff, ShieldAlert, Trash2 } from '@/components/icons'
import { useFlip } from '@/components/motion/flip'
import type { StoreFacts } from '@/components/projects/store-facts'
import type { RunsOn } from '@/components/projects/where-chips'
import { Line, LineGroup, LineName, Lines } from '@/components/shared/lines'
import { StatusWord } from '@/components/shared/status-word'
import { Button } from '@/components/ui/button'
import { ago, when } from '@/data/format'
import type { ProjectDetail } from '@/host/use-project-details'
import { useI18n } from '@/i18n'

export interface ProjectRowData {
  project: ProjectSummary
  facts: StoreFacts
  runs: RunsOn[] | null
  activity: number | null
  detail: ProjectDetail
}

/** Nothing about the project needs a word: its Store answers and its history was read. */
export const projectReady = ({ project, detail }: ProjectRowData) =>
  detail.state === 'loaded' && !project.storeDown && !project.storeOp && !project.refusal && !['down', 'busy', 'unresolved'].includes(String(project.storeState))

/** What keeps a project from being ready, as an icon and a word; nothing when it is. */
export function ProjectRowStatus({ row }: { row: ProjectRowData }) {
  const { t } = useI18n()
  const { project, detail } = row
  const st = project.storeState
  const why = detail.error?.message
  if (st === 'down' || project.storeDown) return <StatusWord tone="danger" icon={st === 'down' ? LinkOff : PowerOff} title={why ?? project.storeDown ?? undefined}>{t('Store down')}</StatusWord>
  if (st === 'busy' || project.storeOp || project.refusal?.code === 'Busy') return <StatusWord tone="warning" icon={ArrowsRotate}>{t('Busy')}</StatusWord>
  if (st === 'unresolved') return <StatusWord tone="quiet" icon={HelpCircle}>{t('Unknown')}</StatusWord>
  if (detail.state === 'error') return <StatusWord tone="warning" icon={LinkOff} title={why}>{t('Unavailable')}</StatusWord>
  if (project.refusal) return <StatusWord tone="warning" icon={ShieldAlert}>{t('Refused')}</StatusWord>
  if (detail.state === 'loading' && detail.branch === null) return <StatusWord tone="quiet" icon={Clock}>{t('Reading…')}</StatusWord>
  return null
}

interface ProjectListProps {
  rows: ProjectRowData[]
  now: number
  onOpen: (key: string) => void
  onDeleteProject: (project: ProjectSummary) => void
  heading?: ReactNode
}

export function ProjectList({ rows, now, onOpen, onDeleteProject, heading }: ProjectListProps) {
  const { t } = useI18n()
  const list = useRef<HTMLUListElement>(null)
  useFlip(list, { leave: true })
  return (
    <Lines>
      <LineGroup heading={heading} aside="wide" label={t('Projects')} list={list}>
        {rows.map((row) => {
          const { project, detail } = row
          const label = t('Delete project {name}', { name: project.name })
          return (
            <Line key={project.key} id={project.key} columns="grid-cols-[minmax(0,14rem)_minmax(0,1fr)_minmax(0,6rem)_5rem]">
              <span className="flex min-w-0 items-center gap-1">
                <LineName title={project.key} onGo={() => onOpen(project.key)}><span data-carry={`title:${project.key}`}>{project.name}</span></LineName>
                <Button type="button" variant="ghost" size="icon-sm" aria-label={label} title={t('Delete project')} onClick={() => onDeleteProject(project)} className="reveal-action relative z-10 text-muted-foreground hover:text-destructive"><Trash2 aria-hidden="true" /></Button>
              </span>
              {projectReady(row)
                ? <span className="truncate text-sm text-muted-foreground" title={detail.versions[0]?.message}>{detail.versions[0] ? detail.versions[0].message || t('(no message)') : t('No versions yet')}</span>
                : <ProjectRowStatus row={row} />}
              <span className="truncate text-sm text-muted-foreground">{project.store}</span>
              <span className="truncate text-right text-sm text-muted-foreground tabular-nums" title={row.activity !== null ? when(row.activity) : undefined}>{row.activity !== null ? ago(row.activity, now) : ''}</span>
            </Line>
          )
        })}
      </LineGroup>
    </Lines>
  )
}
