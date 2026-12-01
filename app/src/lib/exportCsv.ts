import { supabase } from './supabase'
import { WITH_TAGS, withTags } from './expenseTags'
import type { Category, Expense, Member } from './types'
import type { Bill } from './bills'
import { FREQ, MONTHS } from './bills'

/**
 * Data export: spreadsheet files (CSV) of what the person may see. Built on the phone from what the database already allows
 * (parents see the family, a child their own expenses), so nothing new is exposed.
 */

/** A text cell that a spreadsheet would run as a formula (starts with = + - @ or a control character) gets a leading apostrophe. */
export function safeCell(v: string | number): string {
  const s = String(v ?? '')
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s
}

const quote = (s: string) => (/[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)

/** CSV text with a header row. Numbers are written as they are; text goes through safeCell. A BOM first, so Excel reads accents. */
export function toCsv(header: string[], rows: (string | number)[][]): string {
  const line = (r: (string | number)[]) => r.map(c => quote(typeof c === 'number' ? String(c) : safeCell(c))).join(',')
  return '﻿' + [header, ...rows].map(line).join('\r\n') + '\r\n'
}

const euros = (cents: number) => (cents / 100).toFixed(2)

/** Which kind of spending an expense counts as, in words. */
export function kindOf(x: Pick<Expense, 'bill_id' | 'monthly_fee' | 'annual_fee'>): string {
  if (x.bill_id) return x.monthly_fee ? 'monthly bill' : 'yearly bill'
  return x.annual_fee ? 'annual fee' : 'everyday'
}

export const EXPENSE_HEADER = ['date', 'amount_eur', 'category', 'subcategory', 'note', 'tags', 'spent_by', 'kind', 'has_receipt', 'added_on', 'edited_on']

export function expenseRows(expenses: Expense[], cats: Category[], people: Pick<Member, 'user_id' | 'display_name'>[], tags: { id: string; name: string }[], subs: { id: string; name: string }[] = []): (string | number)[][] {
  const sub = new Map(subs.map(x => [x.id, x.name])), cat = new Map(cats.map(c => [c.id, c.name])), who = new Map(people.map(p => [p.user_id, p.display_name])), tag = new Map(tags.map(t => [t.id, t.name]))
  return expenses.map(x => [
    x.spent_on, euros(x.amount_cents), x.category_id ? cat.get(x.category_id) ?? '' : '', x.subcategory_id ? sub.get(x.subcategory_id) ?? '' : '', x.note,
    (x.tag_ids ?? []).map(t => tag.get(t) ?? '').filter(Boolean).join('; '), who.get(x.member_id) ?? '', kindOf(x),
    x.receipt_path ? 'yes' : 'no', (x.created_at ?? '').slice(0, 10), (x.edited_at ?? '').slice(0, 10),
  ])
}

export const CATEGORY_HEADER = ['category', 'subcategory', 'monthly_budget_eur', 'archived']
/** One row per category, each followed by its subcategories (the category column repeats, the subcategory column is empty on the category's own row). */
export const categoryRows = (cats: Category[], subs: { category_id: string; name: string; budget_cents: number; archived: boolean }[] = []): (string | number)[][] =>
  cats.flatMap(c => [[c.name, '', euros(c.budget_cents), c.archived ? 'yes' : 'no'] as (string | number)[], ...subs.filter(x => x.category_id === c.id).map(x => [c.name, x.name, euros(x.budget_cents), x.archived ? 'yes' : 'no'] as (string | number)[])])

export const BILL_HEADER = ['bill', 'amount_eur', 'how_often', 'first_due_month', 'due_day', 'yearly_cost_eur', 'ended']
export const billRows = (bills: Bill[]): (string | number)[][] =>
  bills.map(b => [b.name, euros(b.amount_cents), FREQ[b.times_per_year] ?? String(b.times_per_year), MONTHS[b.due_month - 1] ?? '', b.due_day, euros(b.amount_cents * b.times_per_year), b.archived ? 'yes' : 'no'])

/** The file name: `familyfinance-expenses-2026-11-28.csv`. */
export const fileName = (what: string, today = new Date()) => `familyfinance-${what}-${today.toLocaleDateString('sv')}.csv`

/** Hands the text to the browser as a download. */
export function download(name: string, csv: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const PAGE = 1000

/** Every expense the person can see, oldest first, fetched a page at a time (the database returns at most 1000 rows a request). */
export async function fetchAllExpenses(): Promise<{ rows: Expense[]; error?: string }> {
  const rows: Expense[] = []
  for (let from = 0; ; from += PAGE) {
    const r = await supabase.from('expenses').select(WITH_TAGS).order('spent_on').order('created_at').order('id').range(from, from + PAGE - 1)
    if (r.error) return { rows, error: r.error.message }
    const page = withTags(r.data) as unknown as Expense[]
    rows.push(...page)
    if (page.length < PAGE) return { rows }
  }
}
