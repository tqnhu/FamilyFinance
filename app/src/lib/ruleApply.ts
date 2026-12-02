import { ruleMatches } from './classify'
import { MAX_TAGS } from './expenseTags'
import type { Batch } from './runBatches'
import type { Expense } from './types'

/** Applying a new rule to expenses that were saved before it existed: which ones it would change, and how. */

export type RuleLike = { pattern: string; min_cents: number | null; max_cents: number | null; category_id: string; subcategory_id?: string | null; tag_id: string | null; annual_fee: boolean }
type Source = Pick<Expense, 'id' | 'note' | 'amount_cents' | 'spent_on' | 'category_id' | 'subcategory_id' | 'tag_ids' | 'annual_fee'>

export type Target = {
  id: string; note: string; amount_cents: number; spent_on: string
  categoryId: string; subcategoryId: string | null   // what it will have afterwards
  tagId: string | null                                // a tag the rule adds (the expense lacks it and has room for it)
  annualFee: boolean                                  // the rule makes it an annual fee (it is not one yet)
  prev: { category_id: string | null; subcategory_id: string | null; annual_fee: boolean }
}

/**
 * The expenses the rule matches AND would change. Bill payments are never offered (they are changed on the Plan page).
 * A rule without a subcategory leaves the subcategory alone while the category stays, and clears it when the category changes.
 */
export function ruleTargets(expenses: Source[], rule: RuleLike): Target[] {
  const out: Target[] = []
  for (const e of expenses) {
    if (!e.note || !ruleMatches(rule, e.note, e.amount_cents)) continue
    const sameCat = e.category_id === rule.category_id
    const sub = rule.subcategory_id ?? (sameCat ? e.subcategory_id ?? null : null)
    const tagId = rule.tag_id && !(e.tag_ids ?? []).includes(rule.tag_id) && (e.tag_ids ?? []).length < MAX_TAGS ? rule.tag_id : null
    const annualFee = rule.annual_fee && !e.annual_fee
    if (sameCat && sub === (e.subcategory_id ?? null) && !tagId && !annualFee) continue // nothing to change
    out.push({ id: e.id, note: e.note, amount_cents: e.amount_cents, spent_on: e.spent_on, categoryId: rule.category_id, subcategoryId: sub, tagId, annualFee, prev: { category_id: e.category_id, subcategory_id: e.subcategory_id ?? null, annual_fee: Boolean(e.annual_fee) } })
  }
  return out.sort((a, b) => b.spent_on.localeCompare(a.spent_on))
}

const group = (rows: Target[], patchOf: (r: Target) => Batch['patch'], tagOf: (r: Target) => Pick<Batch, 'addTag' | 'removeTag'>): Batch[] => {
  const by = new Map<string, Batch>()
  for (const r of rows) {
    const patch = patchOf(r), tag = tagOf(r), key = JSON.stringify([patch, tag])
    const b = by.get(key) ?? { patch, ids: [], ...tag }
    b.ids.push(r.id); by.set(key, b)
  }
  return [...by.values()]
}

/** The updates that apply the rule: one request per distinct change. */
export const applyRuleBatches = (rows: Target[]): Batch[] => group(rows, r => ({ category_id: r.categoryId, subcategory_id: r.subcategoryId, ...(r.annualFee ? { annual_fee: true } : {}) }), r => (r.tagId ? { addTag: r.tagId } : {}))

/** The updates that put them back exactly as they were. */
export const undoRuleBatches = (rows: Target[]): Batch[] => group(rows, r => ({ category_id: r.prev.category_id, subcategory_id: r.prev.subcategory_id, ...(r.annualFee ? { annual_fee: r.prev.annual_fee } : {}) }), r => (r.tagId ? { removeTag: r.tagId } : {}))
