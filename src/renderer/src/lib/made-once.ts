import { getLocale } from '@/i18n'

/** Makes something of each thing once, and anew only in another language: what is drawn of it need not be drawn again. */
export function madeOnce<From extends object, To>(make: (from: From) => To): (from: From) => To {
  const made = new WeakMap<From, { locale: string; to: To }>()
  return (from) => {
    const locale = getLocale(), known = made.get(from)
    if (known?.locale === locale) return known.to
    const to = make(from)
    made.set(from, { locale, to })
    return to
  }
}
