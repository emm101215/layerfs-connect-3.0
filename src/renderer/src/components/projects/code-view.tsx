import '@/components/projects/history/history.css'

import { javascript } from '@codemirror/lang-javascript'
import { json } from '@codemirror/lang-json'
import { markdown } from '@codemirror/lang-markdown'
import { HighlightStyle, StreamLanguage, syntaxHighlighting } from '@codemirror/language'
import { shell } from '@codemirror/legacy-modes/mode/shell'
import { EditorState, type Extension } from '@codemirror/state'
import { EditorView, lineNumbers } from '@codemirror/view'
import { tags as t } from '@lezer/highlight'
import { useEffect, useLayoutEffect, useRef } from 'react'

// Colours come from CSS variables, so light and dark follow the app.
const highlight = HighlightStyle.define([
  { tag: [t.comment, t.lineComment, t.blockComment], color: 'var(--hl-comment)', fontStyle: 'italic' },
  { tag: [t.keyword, t.controlKeyword, t.operatorKeyword, t.definitionKeyword, t.moduleKeyword], color: 'var(--hl-keyword)' },
  { tag: [t.string, t.special(t.string), t.regexp], color: 'var(--hl-string)' },
  { tag: [t.number, t.bool, t.null, t.atom], color: 'var(--hl-number)' },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.macroName], color: 'var(--hl-function)' },
  { tag: [t.typeName, t.className, t.tagName, t.angleBracket], color: 'var(--hl-type)' },
  { tag: [t.propertyName, t.attributeName], color: 'var(--hl-property)' },
  { tag: [t.heading], color: 'var(--hl-keyword)', fontWeight: '600' },
  { tag: [t.link, t.url], color: 'var(--hl-function)', textDecoration: 'underline' },
  { tag: [t.emphasis], fontStyle: 'italic' },
  { tag: [t.strong], fontWeight: '600' },
])

const theme = EditorView.theme({
  '&': { fontSize: '14px', backgroundColor: 'var(--code-background)', color: 'var(--foreground)', height: '100%' },
  '.cm-scroller': { fontFamily: 'var(--font-mono)', lineHeight: '1.7', fontVariantLigatures: 'none' },
  '.cm-content': { padding: '12px 0', caretColor: 'transparent' },
  '.cm-gutters': {
    backgroundColor: 'transparent',
    border: 'none',
    color: 'var(--code-line-number, color-mix(in oklab, var(--faint) 75%, transparent))',
  },
  '.cm-lineNumbers .cm-gutterElement': { padding: '0 12px 0 0', minWidth: '40px', fontVariantNumeric: 'tabular-nums', fontSize: '14px' },
  '.cm-line': { padding: '0 16px' },
  '&.cm-focused': { outline: 'none' },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': {
    backgroundColor: 'color-mix(in oklab, var(--primary) 18%, transparent) !important',
  },
})

function language(path: string): Extension {
  if (/\.(tsx?|jsx?|mjs)$/.test(path)) return javascript({ typescript: true, jsx: true })
  if (path.endsWith('.json')) return json()
  if (path.endsWith('.md')) return markdown()
  if (path.endsWith('.sh')) return StreamLanguage.define(shell)
  return []
}

/** The one stretch of `now` that differs from `was`: what is the same before and after it stays as it is on screen. */
function changeOf(was: string, now: string) {
  const shorter = Math.min(was.length, now.length)
  let from = 0
  while (from < shorter && was.charCodeAt(from) === now.charCodeAt(from)) from++
  let end = 0
  while (end < shorter - from && was.charCodeAt(was.length - 1 - end) === now.charCodeAt(now.length - 1 - end)) end++
  return { from, to: was.length - end, insert: now.slice(from, now.length - end) }
}

interface CodeViewProps {
  path: string
  /** May grow at its end, or become another version's: the reader keeps their place. */
  text: string
  /** The reader is within a screen of the end. */
  onNearEnd?: () => void
}

/** A read-only file view. */
export function CodeView({ path, text, onNearEnd }: CodeViewProps) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const shown = useRef('')
  const nearEnd = useRef(onNearEnd)
  nearEnd.current = onNearEnd

  useLayoutEffect(() => {
    if (!host.current) return
    const editor = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: '',
        extensions: [
          // LayerFS ends a line at a line feed only; so do the numbers here.
          EditorState.lineSeparator.of('\n'),
          EditorState.readOnly.of(true),
          EditorView.editable.of(false),
          lineNumbers(),
          language(path),
          syntaxHighlighting(highlight),
          theme,
        ],
      }),
    })
    view.current = editor
    shown.current = ''
    return () => { view.current = null; editor.destroy() }
  }, [path])

  useLayoutEffect(() => {
    const editor = view.current
    if (!editor) return
    const changes = editor.state.changes(changeOf(shown.current, text))
    // By itself the editor takes a reader who is at its end along to the new end, and so through the whole file.
    editor.dispatch({ changes, effects: editor.scrollSnapshot().map(changes) })
    shown.current = text
  }, [path, text])

  useEffect(() => {
    const scroller = view.current?.scrollDOM
    if (!scroller) return
    const look = () => { if (scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < scroller.clientHeight) nearEnd.current?.() }
    const frame = requestAnimationFrame(look)
    scroller.addEventListener('scroll', look, { passive: true })
    return () => { cancelAnimationFrame(frame); scroller.removeEventListener('scroll', look) }
  }, [path, text])

  return <div ref={host} className="code-view h-full min-h-0 overflow-hidden [&_.cm-editor]:h-full" />
}
