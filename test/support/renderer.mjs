// Loads the renderer's own modules into a Node test, by the names the app imports them by
// (`@/data/strata`). Words come back in English with their {values} filled in.
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import ts from 'typescript'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const ROOTS = { '@/': 'src/renderer/src/', '@shared/': 'src/shared/' }
const WORDS = `data:text/javascript,${encodeURIComponent(`
  export const t = (text, values = {}) => text.replace(/\\{(\\w+)\\}/g, (_, key) => String(values[key] ?? '{' + key + '}'))
  export const getLocale = () => 'en'
  export const localeTag = () => 'en-US'
  export const useI18n = () => ({ t, locale: 'en' })
`)}`

registerHooks({
  resolve(name, context, next) {
    if (name === '@/i18n') return { url: WORDS, format: 'module', shortCircuit: true }
    const alias = Object.keys(ROOTS).find((start) => name.startsWith(start))
    if (!alias) return next(name, context)
    const [path, window] = name.slice(alias.length).split('?')
    const { href } = pathToFileURL(resolve(root, ROOTS[alias], `${path}.ts`))
    // What a module of one window imports belongs to that window too.
    const of = window ? `?${window}` : /\?window=\d+$/.exec(context.parentURL ?? '')?.[0] ?? ''
    return { url: href + of, format: 'module', shortCircuit: true }
  },
  load(url, context, next) {
    if (!url.startsWith('file:') || !/\.ts(\?window=\d+)?$/.test(url)) return next(url, context)
    const { outputText } = ts.transpileModule(readFileSync(fileURLToPath(url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2023, verbatimModuleSyntax: true } })
    return { format: 'module', source: outputText, shortCircuit: true }
  },
})

export const load = (name) => import(name)

let windows = 0
/** The modules as a window that was just opened has them: they share nothing with those loaded before. */
export function openWindow(...names) {
  const window = `window=${++windows}`
  return Promise.all(names.map((name) => import(`${name}?${window}`)))
}
