/**
 * Search by note or amount. One box, a few kinds of word:
 *   lidl      → the note contains it (any case, accents ignored)
 *   12.50     → the amount is €12.50 (or the note contains "12.50")
 *   >20  <5   → more than / less than (in euros)
 *   10-50     → an amount from 10 to 50 euros, both included
 * Every word has to match, so "lidl >20" is Lidl expenses over €20.
 */
export type Query = { words: string[]; exact: number[]; min: number | null; max: number | null }

const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const NUM = '\\d+(?:[.,]\\d{1,2})?'
const cents = (s: string) => Math.round(Number(s.replace(',', '.')) * 100)

export function parseQuery(text: string): Query {
  const q: Query = { words: [], exact: [], min: null, max: null }
  for (const raw of text.trim().split(/\s+/).filter(Boolean)) {
    let m: RegExpMatchArray | null
    if ((m = raw.match(new RegExp(`^>(${NUM})$`)))) q.min = Math.max(q.min ?? 0, cents(m[1]) + 1) // more than: one cent above
    else if ((m = raw.match(new RegExp(`^<(${NUM})$`)))) q.max = Math.min(q.max ?? Infinity, cents(m[1]) - 1)
    else if ((m = raw.match(new RegExp(`^(${NUM})-(${NUM})$`)))) { const a = cents(m[1]), b = cents(m[2]); q.min = Math.max(q.min ?? 0, Math.min(a, b)); q.max = Math.min(q.max ?? Infinity, Math.max(a, b)) }
    else if (new RegExp(`^${NUM}$`).test(raw)) { q.exact.push(cents(raw)); q.words.push(plain(raw)) } // "12.50": the amount, or text in the note
    else q.words.push(plain(raw))
  }
  return q
}

/** True when nothing was typed (so nothing should be filtered). */
export const emptyQuery = (q: Query) => q.words.length === 0 && q.min === null && q.max === null

export function matchesQuery(x: { note: string | null; amount_cents: number }, q: Query): boolean {
  if (emptyQuery(q)) return true
  if (q.min !== null && x.amount_cents < q.min) return false
  if (q.max !== null && x.amount_cents > q.max) return false
  const note = plain(x.note ?? '')
  let e = 0
  for (const w of q.words) {
    const isAmount = /^\d+(?:[.,]\d{1,2})?$/.test(w)
    if (isAmount) {
      const c = q.exact[e++]
      if (x.amount_cents !== c && !note.includes(w)) return false
    } else if (!note.includes(w)) return false
  }
  return true
}

export const filterBySearch = <T extends { note: string | null; amount_cents: number }>(rows: T[], text: string): T[] => {
  const q = parseQuery(text)
  return emptyQuery(q) ? rows : rows.filter(x => matchesQuery(x, q))
}

/** "lidl, over €20" for sentences like "Everyday spending matching …". */
export const describeQuery = (text: string) => text.trim().replace(/\s+/g, ' ')
