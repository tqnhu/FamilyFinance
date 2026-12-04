import { classify, type History, type Rule } from './classify'
import type { Category, Expense } from './types'
import { MAX_TAGS } from './expenseTags'

/** Tidy up Other: past expenses filed under Other that the rules, history or starter list can now place. */

type Source = Pick<Expense, 'id' | 'note' | 'amount_cents' | 'spent_on' | 'category_id' | 'tag_ids' | 'annual_fee'> & { subcategory_id?: string | null }

export type Candidate = {
  id: string; note: string; amount_cents: number; spent_on: string
  categoryId: string; confidence: 'high' | 'medium'; source: 'rule' | 'history' | 'keyword' | 'ai' | 'none'; why: string
  subId: string | null        // the subcategory it goes to (a rule can name one; the person can pick one)
  tagId: string | null        // set only when a rule names a tag the expense does not have yet (and it has room for one)
  annualFee: boolean          // set only when a rule says annual fee and the expense is not one yet
  prev: { category_id: string | null; annual_fee: boolean; subcategory_id: string | null }
}

/**
 * `other` is the Other category: it is never suggested, and what the family filed there teaches nothing.
 * Returns the expenses that have a suggestion, newest first, and how many have none.
 */
export function tidyCandidates(expenses: Source[], cats: Category[], other: string, history: History, rules: Rule[]): { rows: Candidate[]; none: number; left: Source[] } {
  const usable = cats.filter(c => c.id !== other)
  const usableRules = rules.filter(r => r.category_id !== other)
  const rows: Candidate[] = []
  let none = 0
  const left: Source[] = [] // the ones nothing could place: what AI help can be asked about
  for (const e of expenses) {
    if (e.category_id !== other) continue
    const s = e.note ? classify(e.note, history, usable, { rules: usableRules, cents: e.amount_cents }) : null
    if (!s) { none++; left.push(e); continue }
    rows.push({
      id: e.id, note: e.note, amount_cents: e.amount_cents, spent_on: e.spent_on,
      categoryId: s.categoryId, confidence: s.confidence, source: s.source, why: s.why,
      tagId: s.tagId && !(e.tag_ids ?? []).includes(s.tagId) && (e.tag_ids ?? []).length < MAX_TAGS ? s.tagId : null,
      annualFee: Boolean(s.annualFee) && !e.annual_fee, subId: s.subcategoryId ?? null,
      prev: { category_id: e.category_id, annual_fee: Boolean(e.annual_fee), subcategory_id: e.subcategory_id ?? null },
    })
  }
  rows.sort((a, b) => b.spent_on.localeCompare(a.spent_on))
  return { rows, none, left }
}

/** A suggestion from AI help as a row to tick (only "high" starts ticked, the isOn rule on the screen). */
export const aiCandidate = (e: Source, categoryId: string, confidence: 'high' | 'medium', why: string, subId: string | null = null): Candidate => ({
  id: e.id, note: e.note, amount_cents: e.amount_cents, spent_on: e.spent_on, categoryId, confidence, source: 'ai', why: why || 'Suggested by AI help.',
  tagId: null, annualFee: false, subId, prev: { category_id: e.category_id, annual_fee: Boolean(e.annual_fee), subcategory_id: e.subcategory_id ?? null },
})

/** An expense nothing could place: listed with no category, so the person can choose one (or leave it). */
export const blankCandidate = (e: Source): Candidate => ({
  id: e.id, note: e.note, amount_cents: e.amount_cents, spent_on: e.spent_on, categoryId: '', confidence: 'medium', source: 'none', why: 'No suggestion. Choose a category, or leave it in Other.',
  tagId: null, annualFee: false, subId: null, prev: { category_id: e.category_id, annual_fee: Boolean(e.annual_fee), subcategory_id: e.subcategory_id ?? null },
})

/** `addTag` / `removeTag` change the tags of the same expenses (a tag the rule added is taken off again on undo). */
export type Batch = { patch: { category_id: string | null; annual_fee?: boolean; subcategory_id?: string | null }; ids: string[]; addTag?: string; removeTag?: string }

const group = (rows: Candidate[], patchOf: (r: Candidate) => Batch['patch'], tagOf: (r: Candidate) => Pick<Batch, 'addTag' | 'removeTag'>): Batch[] => {
  const by = new Map<string, Batch>()
  for (const r of rows) {
    const patch = patchOf(r), tag = tagOf(r), key = JSON.stringify([patch, tag])
    const b = by.get(key) ?? { patch, ids: [], ...tag }
    b.ids.push(r.id); by.set(key, b)
  }
  return [...by.values()]
}

/** The updates that move the chosen expenses: one per distinct change, so a request touches many rows at once. */
export const applyBatches = (rows: Candidate[]): Batch[] => group(rows, r => ({
  category_id: r.categoryId, ...(r.annualFee ? { annual_fee: true } : {}),
  ...(r.subId !== r.prev.subcategory_id ? { subcategory_id: r.subId } : {}), // only when it changes (Other has none, so usually when one is chosen)
}), r => (r.tagId ? { addTag: r.tagId } : {}))

/** The updates that put them back exactly as they were. */
export const undoBatches = (rows: Candidate[]): Batch[] => group(rows, r => ({
  category_id: r.prev.category_id, ...(r.annualFee ? { annual_fee: r.prev.annual_fee } : {}),
  ...(r.subId !== r.prev.subcategory_id ? { subcategory_id: r.prev.subcategory_id } : {}),
}), r => (r.tagId ? { removeTag: r.tagId } : {}))
