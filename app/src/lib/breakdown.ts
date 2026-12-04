import { isSeparateBill } from './expense'
import { monthOffset, parseMonthKey } from './category'
import type { SummaryRow } from './year'
import type { Category, Expense } from './types'
import type { Subcategory } from './subcategories'

/** Where the money goes: spending split into categories, each with its share of the total. */

/** Colours for the biggest slices, then grey for "more categories". They differ in lightness as well as hue. */
export const SLICE_COLORS = ['#3f7a4b', '#b06f1f', '#3d7fa6', '#9a5c89', '#6f68b0']
export const REST_COLOR = '#77776a'
export const MAX_SLICES = 5

type Row = Pick<Expense, 'category_id' | 'subcategory_id' | 'tag_ids' | 'amount_cents' | 'bill_id' | 'monthly_fee' | 'annual_fee' | 'spent_on'>
type TagName = { id: string; name: string }

export type Detail = { name: string; cents: number; pct: number; width: number; sub?: boolean; budget?: number }
export type Slice = {
  id: string; name: string; emoji: string; color: string
  cents: number; pct: number               // pct is a share of the whole, one decimal; all slices add up to exactly 100
  prev: number | null; delta: number | null // the comparison period, when there is one
  group: boolean                           // true for the "N more categories" slice
  categoryId: string | null                // set for a real category: the detail page can be opened
  keys: string[]                           // category keys inside the slice
  detailTitle: string; details: Detail[]
  bySub?: boolean                          // the details are subcategories (otherwise tags, or the categories of the group)
}
export type Breakdown = { total: number; prevTotal: number | null; delta: number | null; separateBills: number; slices: Slice[] }

/** Shares as tenths of a percent that add up to exactly 1000: the largest remainders get the leftover tenths. */
export function tenths(values: number[]): number[] {
  const total = values.reduce((s, v) => s + v, 0)
  if (total <= 0) return values.map(() => 0)
  const raw = values.map(v => (v / total) * 1000)
  const out = raw.map(Math.floor)
  let left = 1000 - out.reduce((s, v) => s + v, 0)
  const order = raw.map((r, i) => ({ i, rem: r - Math.floor(r) })).sort((a, b) => b.rem - a.rem || a.i - b.i)
  for (const o of order) { if (left <= 0) break; out[o.i] += 1; left -= 1 }
  return out
}

type Item = { key: string; name: string; emoji: string; cents: number; prev: number; categoryId: string | null }

const NONE = 'none'
const keyOf = (id: string | null) => id ?? NONE

function ranked(items: Item[]): Item[] {
  return items.filter(i => i.cents > 0).sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name))
}

/** The biggest `max` categories as their own slices, and everything else as one group (only when it holds two or more). */
function makeSlices(all: Item[], hasPrev: boolean, detailsOf: (it: Item) => Detail[], max = MAX_SLICES): Slice[] {
  const items = ranked(all)
  const pcts = tenths(items.map(i => i.cents))
  const withPct = items.map((it, i) => ({ it, t: pcts[i] }))
  const solo = items.length > max + 1 ? withPct.slice(0, max) : withPct // a group of one would just hide a name
  const rest = items.length > max + 1 ? withPct.slice(max) : []
  const slices: Slice[] = solo.map(({ it, t }, i) => ({
    id: it.key, name: it.name, emoji: it.emoji, color: i < max ? SLICE_COLORS[i] : REST_COLOR, cents: it.cents, pct: t / 10,
    prev: hasPrev ? it.prev : null, delta: hasPrev ? it.cents - it.prev : null, group: false, categoryId: it.categoryId, keys: [it.key],
    detailTitle: `Tags in ${it.name}, share of the category`, details: detailsOf(it),
  })).map(sl => (sl.details.some(d => d.sub) ? { ...sl, bySub: true, detailTitle: `Subcategories in ${sl.name}` } : sl))
  if (rest.length) {
    const cents = rest.reduce((s, r) => s + r.it.cents, 0), prev = rest.reduce((s, r) => s + r.it.prev, 0)
    slices.push({
      id: 'more', name: `${rest.length} more categories`, emoji: '', color: REST_COLOR, cents, pct: rest.reduce((s, r) => s + r.t, 0) / 10,
      prev: hasPrev ? prev : null, delta: hasPrev ? cents - prev : null, group: true, categoryId: null, keys: rest.map(r => r.it.key),
      detailTitle: 'Inside this group, share of all spending',
      details: rest.map(r => ({ name: r.it.name, cents: r.it.cents, pct: r.t / 10, width: Math.round((r.it.cents / cents) * 100) })),
    })
  }
  return slices
}

/**
 * A category opened into its subcategories: each with its spending and (monthly) budget, then what has none. null when the category has
 * no subcategory worth showing (then its tags are shown instead). Shares are of the category and add up to 100.
 */
export function subDetails(entries: { sub: string | null; cents: number }[], subs: Subcategory[], categoryId: string | null, budgetFactor = 1): Detail[] | null {
  if (!categoryId) return null
  const mine = subs.filter(x => x.category_id === categoryId)
  const by = new Map<string | null, number>()
  for (const e of entries) by.set(e.sub, (by.get(e.sub) ?? 0) + e.cents)
  const shown = mine.filter(x => (by.get(x.id) ?? 0) > 0 || (!x.archived && x.budget_cents > 0))
  if (!shown.length) return null
  const rows = [...shown.map(x => ({ name: x.archived ? `${x.name} (archived)` : x.name, cents: by.get(x.id) ?? 0, budget: x.archived ? 0 : x.budget_cents * budgetFactor })).sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name))]
  const none = by.get(null) ?? 0
  if (none > 0) rows.push({ name: 'No subcategory', cents: none, budget: 0 })
  const pcts = tenths(rows.map(r => r.cents)), top = Math.max(...rows.map(r => r.cents), 1)
  return rows.map((r, i) => ({ name: r.name, cents: r.cents, pct: pcts[i] / 10, width: Math.round((r.cents / top) * 100), sub: true, budget: r.budget }))
}

const sum = (xs: { amount_cents: number }[]) => xs.reduce((s, x) => s + x.amount_cents, 0)

/**
 * One month, split by category. `cur` and `prev` hold the expenses of the month and of the period to compare with (or null).
 * Same rule as Home: monthly fees count as everyday spending, yearly and other non-monthly bill payments are left out and reported apart.
 */
export function breakdown(cur: Row[], prev: Row[] | null, cats: Category[], tags: TagName[], subs: Subcategory[] = []): Breakdown {
  const everyday = (xs: Row[]) => xs.filter(x => !isSeparateBill(x))
  const c = everyday(cur), p = prev ? everyday(prev) : []
  const byCat = new Map<string, Row[]>()
  for (const x of c) byCat.set(keyOf(x.category_id), [...(byCat.get(keyOf(x.category_id)) ?? []), x])
  const prevBy = new Map<string, number>()
  for (const x of p) prevBy.set(keyOf(x.category_id), (prevBy.get(keyOf(x.category_id)) ?? 0) + x.amount_cents)

  const keys = new Set<string>([...byCat.keys(), ...prevBy.keys()])
  const items: Item[] = [...keys].map(k => {
    const cat = cats.find(x => x.id === k)
    return { key: k, name: cat?.name ?? 'Uncategorised', emoji: cat?.emoji ?? '📦', cents: sum(byCat.get(k) ?? []), prev: prevBy.get(k) ?? 0, categoryId: cat ? cat.id : null }
  })

  const tagName = (id: string | null) => (id === null ? 'No tag' : tags.find(t => t.id === id)?.name ?? 'Tag')
  const detailsOf = (it: Item): Detail[] => {
    const rows = byCat.get(it.key) ?? []
    const bySub = subDetails(rows.map(x => ({ sub: x.subcategory_id ?? null, cents: x.amount_cents })), subs, it.categoryId)
    if (bySub) return bySub
    const byTag = new Map<string | null, number>()
    // an expense with several tags counts in full under each of them (the slices of a category still add up to the category)
    for (const x of rows) for (const t of x.tag_ids?.length ? x.tag_ids : [null]) byTag.set(t, (byTag.get(t) ?? 0) + x.amount_cents)
    const list = [...byTag.entries()].map(([id, cents]) => ({ id, cents })).sort((a, b) => (a.id === null ? 1 : 0) - (b.id === null ? 1 : 0) || b.cents - a.cents)
    // shares of the category: they can add up to more than 100% when an expense carries several tags
    const share = (c: number) => (it.cents > 0 ? Math.round((c / it.cents) * 1000) / 10 : 0)
    return list.map(l => ({ name: tagName(l.id), cents: l.cents, pct: share(l.cents), width: Math.min(100, Math.round(share(l.cents))) }))
  }

  const total = sum(c), prevTotal = prev ? sum(p) : null
  return {
    total, prevTotal, delta: prevTotal === null ? null : total - prevTotal,
    separateBills: sum(cur.filter(isSeparateBill)),
    slices: makeSlices(items, prev !== null, detailsOf),
  }
}

export type YearBreakdown = {
  total: number; separateBills: number; slices: Slice[]
  mix: { month: number; cents: number[] }[]   // per month, the spending of each slice (same order as `slices`)
}

/** A whole year from the database's (month x category x kind) rows. */
/** With `includeBills`, yearly bills and annual fees are counted in their categories instead of being kept apart. */
export function yearBreakdown(rows: SummaryRow[], cats: Category[], includeBills = false, subs: Subcategory[] = []): YearBreakdown {
  const everyday = includeBills ? rows : rows.filter(r => !r.is_bill)
  const byCat = new Map<string, number>()
  for (const r of everyday) byCat.set(keyOf(r.category_id), (byCat.get(keyOf(r.category_id)) ?? 0) + r.total_cents)
  const items: Item[] = [...byCat.entries()].map(([k, cents]) => {
    const cat = cats.find(x => x.id === k)
    return { key: k, name: cat?.name ?? 'Uncategorised', emoji: cat?.emoji ?? '📦', cents, prev: 0, categoryId: cat ? cat.id : null }
  })
  const slices = makeSlices(items, false, it => subDetails(everyday.filter(r => keyOf(r.category_id) === it.key).map(r => ({ sub: r.subcategory_id ?? null, cents: r.total_cents })), subs, it.categoryId, 12) ?? []).map(s => (s.bySub ? s : { ...s, detailTitle: '', details: [] }))
  const mix = Array.from({ length: 12 }, (_, i) => ({
    month: i + 1,
    cents: slices.map(s => everyday.filter(r => r.month === i + 1 && s.keys.includes(keyOf(r.category_id))).reduce((a, r) => a + r.total_cents, 0)),
  }))
  return {
    total: everyday.reduce((s, r) => s + r.total_cents, 0),
    separateBills: includeBills ? 0 : rows.filter(r => r.is_bill).reduce((s, r) => s + r.total_cents, 0),
    slices, mix,
  }
}

const iso = (d: Date) => d.toLocaleDateString('sv')

/**
 * The dates to read for a month and for the period it is compared with.
 * The month being lived in is compared with the same days of last month; a finished month with the whole of the one before.
 * `end` values are exclusive.
 */
export function monthWindows(key: string, now = new Date()) {
  const v = parseMonthKey(key) ?? new Date(now.getFullYear(), now.getMonth(), 1)
  const current = monthOffset(key, now) === 0
  const prevStart = new Date(v.getFullYear(), v.getMonth() - 1, 1)
  const prevDays = new Date(v.getFullYear(), v.getMonth(), 0).getDate()
  const cutDay = current ? Math.min(now.getDate(), prevDays) : prevDays
  return {
    current, lastDay: current ? now.getDate() : new Date(v.getFullYear(), v.getMonth() + 1, 0).getDate(),
    start: iso(v), end: iso(new Date(v.getFullYear(), v.getMonth() + 1, 1)),
    prevStart: iso(prevStart), prevEnd: iso(new Date(prevStart.getFullYear(), prevStart.getMonth(), cutDay + 1)),
  }
}

/** Splits the rows read for the month and the one before into the two periods. */
export function splitForComparison<T extends { spent_on: string }>(rows: T[], key: string, now = new Date()): { cur: T[]; prev: T[] } {
  const w = monthWindows(key, now)
  return {
    cur: rows.filter(x => x.spent_on >= w.start && x.spent_on < w.end),
    prev: rows.filter(x => x.spent_on >= w.prevStart && x.spent_on < w.prevEnd),
  }
}
