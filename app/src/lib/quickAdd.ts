import { ambiguousAmountHint, parseEuro } from './money'
import { getLocal, removeLocal, setLocal } from './local'

/**
 * Apple Pay quick-add (ROADMAP #53). An iPhone Shortcuts automation opens the app at
 * `/#add=1&amount=12,50&note=Shop`. The part after `#` is never sent to a server, so the amount and shop stay out of
 * hosting logs. (The older `/?add=1&…` form still works.) The link only fills in the Add expense form: nothing is saved from it.
 * Anyone could send somebody such a link, so everything in it is treated as untrusted text.
 */
export type QuickAdd = {
  /** The amount for the form, "12.50", or "" when the link had none we could read safely. */
  amount: string
  /** A plain one-line note. */
  note: string
  /** Why the amount is empty (shown to the person), or null. */
  problem: string | null
}

export const QUICK_NOTE_MAX = 80
export const QUICK_KEEP_MS = 30 * 60 * 1000 // how long a link waits while someone signs in
const KEY = 'ff-quick-add'
export const QUICK_PARAMS = ['add', 'amount', 'note'] as const

const NO_AMOUNT = 'We could not read an amount from the link. Type it in.'

// eslint-disable-next-line no-control-regex -- removing control characters is the point
const CONTROL = new RegExp('[\\u0000-\\u001f\\u007f\\u2028\\u2029\\u202a-\\u202e\\u2066-\\u2069]', 'g')
/** Control characters, line breaks and the characters that flip text direction, removed; spaces squeezed; cut to a sensible length. */
export function cleanNote(raw: string): string {
  return raw.replace(CONTROL, ' ').replace(/\s+/g, ' ').trim().slice(0, QUICK_NOTE_MAX)
}

/** "€12,50", "12.50 EUR" and "12,50 €" (with a non-breaking space) all become the plain number first. */
const cleanAmount = (raw: string) => raw.replace(/[  ]/g, '').replace(/€|eur(os)?/gi, '').trim()

/** The part of the address a quick-add link lives in: the `#…` part, or else the older `?…` part. Pass the result to the functions below. */
export function quickAddAddress(loc: { search: string; hash: string }): string {
  return new URLSearchParams(loc.hash.replace(/^#/, '')).get('add') === '1' ? loc.hash : loc.search
}

/** What the address asks for, or null when it is not a quick-add link at all. `where` starts with `#` or `?`. */
export function readQuickAdd(where: string): QuickAdd | null {
  const p = new URLSearchParams(where.replace(/^[#?]/, ''))
  if (p.get('add') !== '1') return null
  const raw = cleanAmount(p.get('amount') ?? '')
  const cents = parseEuro(raw)
  const note = cleanNote(p.get('note') ?? '')
  if (cents) return { amount: (cents / 100).toFixed(2), note, problem: null }
  return { amount: '', note, problem: (raw && ambiguousAmountHint(raw)) || NO_AMOUNT }
}

type Saved = { q: QuickAdd; at: number }
function readSaved(now: number): QuickAdd | null {
  try {
    const s = JSON.parse(getLocal(KEY) ?? 'null') as Saved | null
    if (s && typeof s.at === 'number' && now - s.at >= 0 && now - s.at <= QUICK_KEEP_MS && s.q && typeof s.q.amount === 'string' && typeof s.q.note === 'string') {
      return { amount: s.q.amount, note: cleanNote(s.q.note), problem: s.q.amount ? null : (typeof s.q.problem === 'string' ? s.q.problem : NO_AMOUNT) }
    }
  } catch { /* an old or damaged value is ignored */ }
  return null
}

/** Signed out: keep the link's values on this device while the person signs in (Google sign-in comes back without them). */
export function stashQuickAdd(search: string, now = Date.now()): void {
  const q = readQuickAdd(search)
  if (q) setLocal(KEY, JSON.stringify({ q, at: now } satisfies Saved))
}

/** The pending quick-add, from the address or the kept copy, without using it up. */
export function peekQuickAdd(search: string, now = Date.now()): QuickAdd | null {
  return readQuickAdd(search) ?? readSaved(now)
}

/** The pending quick-add, from the address or the kept copy. The kept copy is deleted either way, so it opens the form only once. */
export function takeQuickAdd(search: string, now = Date.now()): QuickAdd | null {
  const q = readQuickAdd(search) ?? readSaved(now)
  removeLocal(KEY)
  return q
}

/** The address search without the quick-add parts (other parts, such as ?month=, stay). */
export function withoutQuickAdd(search: string): string {
  const p = new URLSearchParams(search)
  for (const k of QUICK_PARAMS) p.delete(k)
  const s = p.toString()
  return s ? `?${s}` : ''
}

/** The link a person pastes into the Shortcuts automation: the two variables are put in by Shortcuts, not by us. */
export const quickAddLink = (origin: string) => `${origin}/#add=1&amount=[Amount]&note=[Merchant]`

/** An expense already saved for the same day and amount with the same note: the automation can fire twice. */
export function findDuplicate<T extends { note: string }>(sameDayAndAmount: T[], note: string): T | null {
  const k = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase()
  return sameDayAndAmount.find(e => k(e.note) === k(note)) ?? null
}
