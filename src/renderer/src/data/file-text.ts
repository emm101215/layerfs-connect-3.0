// A saved file's text, put together from the windows of lines LayerFS answers with.
import type { FileWindow, StorageInteger } from '@shared/host-api'

import type { Unfinished } from '@/data/paged'

/** As far as it was read; `next` is the line to read on from. */
export interface FileText extends Unfinished<number> {
  /** As it was saved, byte for byte, but for the lines in `cut`. */
  text: string
  size: StorageInteger | null
  /** Lines too long for one answer, by number: only their beginning is here. */
  cut: readonly number[]
  /** The line from which nothing can be shown: it is not text from there on, or LayerFS held it back. */
  stopped: { line: number; binary: boolean } | null
}

export const unreadText: FileText = { text: '', size: null, cut: [], stopped: null, next: 1, reading: false, error: null }

const breaks = (text: string) => text.split('\n').length - 1

/** The text with the window at `file.next` added. */
export function withWindow(file: FileText, window: FileWindow): FileText {
  const line = file.next
  if (line === null) throw new Error('This file was read to its end.')
  const size = window.size ?? file.size
  if (window.text === null) return { ...file, size, stopped: { line, binary: window.binary }, next: null }
  const next = window.next_line ?? null
  if (next !== null && next <= line) throw new Error(`The window at line ${line} says the next one starts at line ${next}.`)
  const cut = window.line_truncated === true
  let { text } = window
  if (next !== null) {
    // Every line but a file's last ends in a line break. A line that was cut has lost its own:
    // it is put back, so that the lines after it keep their numbers.
    const missing = next - line - breaks(text)
    if (cut) text += '\n'.repeat(Math.max(0, missing))
    else if (missing > 0 && !text.endsWith('\n')) text += '\n'
  }
  return { ...file, text: file.text + text, size, cut: cut ? [...file.cut, line] : file.cut, next }
}
