// The projects to choose from, each by its name; with its Store where two have the same one.
import { projectKey, projectLabel, projectRef, type ProjectSummary } from '@shared/host-api'

export interface ProjectChoice {
  value: string
  label: string
}

/** The catalog's, and `others` it does not list, or not any more: one that a link names, or that there are records of. */
export function projectChoices(projects: readonly Pick<ProjectSummary, 'key'>[] | undefined, others: readonly string[]): ProjectChoice[] {
  const keys = [...new Set([...(projects ?? []).map(projectKey), ...others])]
  const times = new Map<string, number>()
  for (const key of keys) times.set(projectRef(key).name, (times.get(projectRef(key).name) ?? 0) + 1)
  return keys.map((value) => ({ value, label: times.get(projectRef(value).name) === 1 ? projectRef(value).name : projectLabel(value) }))
}
