import { dueDates, isMonthlyBill, yearlyCost, type Bill, type Payment } from './bills'
import type { Category } from './types'
import type { SummaryRow } from './year'

/** What the everyday budget suggestions are based on. */
export type Basis = 'average' | 'busiest' | 'current'

/** The year the suggestions learn from and the year they plan. From January to March the year just ended is the better teacher. */
export function planYears(now: Date): { base: number; plan: number } {
  const y = now.getFullYear()
  const base = now.getMonth() < 3 ? y - 1 : y
  return { base, plan: base + 1 }
}

/** How many months of `base` the figures cover: all twelve for a finished year, else the months so far (the current month counts from the 15th). */
export function monthsOfData(now: Date, base: number): number {
  if (base < now.getFullYear()) return 12
  const m = now.getMonth() + 1 - (now.getDate() < 15 ? 1 : 0)
  return Math.min(12, Math.max(1, m))
}

export const roundUp = (cents: number, step: number) => Math.ceil(cents / step) * step
const normName = (s: string | null | undefined) => (s ?? '').trim().toLowerCase().replace(/\s+/g, ' ')

/* ---------------- yearly fees and bills ---------------- */

/** One yearly, half-yearly or quarterly bill, or an annual fee that was paid as an ordinary expense. Amounts are for the whole year. */
export type FeeLine = {
  key: string; kind: 'bill' | 'fee'; name: string; categoryId: string | null
  times: number; dueMonths: number[]; dueDay: number; baseCents: number; billId?: string
}
export type FeeExpense = { note: string | null; amount_cents: number; spent_on: string; category_id: string | null; bill_id?: string | null }

/**
 * What the family paid in `base` for things that do not come every month: each bill (what was paid for it that year, or its set amount
 * when nothing was paid yet) and each annual-fee expense (added up by its note). An annual fee that has the name of a bill is left out,
 * it would count twice. Sorted by the month they fall due in the planned year.
 */
export function feeLines(bills: Bill[], payments: Payment[], fees: FeeExpense[], base: number): FeeLine[] {
  const out: FeeLine[] = []
  for (const b of bills) {
    if (b.archived || isMonthlyBill(b)) continue
    const paid = payments.filter(p => p.bill_id === b.id && p.expenses?.spent_on.startsWith(String(base))).reduce((s, p) => s + (p.expenses?.amount_cents ?? 0), 0)
    out.push({
      key: 'bill:' + b.id, kind: 'bill', name: b.name, categoryId: b.category_id, times: b.times_per_year, dueDay: b.due_day, billId: b.id,
      dueMonths: dueDates(b, base + 1).map(d => Number(d.slice(5, 7))).sort((x, y) => x - y), baseCents: paid > 0 ? paid : yearlyCost(b),
    })
  }
  const billNames = new Set(bills.map(b => normName(b.name)))
  const groups = new Map<string, FeeExpense[]>()
  for (const e of fees) {
    if (e.bill_id) continue
    const k = normName(e.note) || 'annual fee'
    if (billNames.has(k)) continue
    groups.set(k, [...(groups.get(k) ?? []), e])
  }
  for (const [k, list] of groups) {
    const last = list.reduce((a, c) => (c.spent_on > a.spent_on ? c : a))
    out.push({
      key: 'fee:' + k, kind: 'fee', name: (last.note ?? '').trim() || 'Annual fee', categoryId: last.category_id, times: 1,
      dueMonths: [Number(last.spent_on.slice(5, 7))], dueDay: Number(last.spent_on.slice(8, 10)), baseCents: list.reduce((s, e) => s + e.amount_cents, 0),
    })
  }
  return out.sort((a, b) => a.dueMonths[0] - b.dueMonths[0] || a.name.localeCompare(b.name))
}

/** The suggested amount for a year: last year's amount, plus `pct` per cent rounded to a whole euro; or the family's own `override`. */
export function planFee(line: FeeLine, pct: number, override?: number): number {
  if (override !== undefined) return override
  return pct === 0 ? line.baseCents : Math.round(line.baseCents * (1 + pct / 100) / 100) * 100
}

export type FeeGroup = { categoryId: string | null; name: string; emoji: string; lines: FeeLine[]; baseCents: number }

/** The lines grouped by category, the category that cost most last year first, "Uncategorised" last. */
export function groupFees(lines: FeeLine[], cats: Pick<Category, 'id' | 'name' | 'emoji'>[]): FeeGroup[] {
  const by = new Map<string | null, FeeLine[]>()
  for (const l of lines) by.set(l.categoryId, [...(by.get(l.categoryId) ?? []), l])
  const groups = [...by].map(([id, ls]) => {
    const c = cats.find(x => x.id === id)
    return { categoryId: id, name: c?.name ?? 'Uncategorised', emoji: c?.emoji ?? '📦', lines: ls, baseCents: ls.reduce((s, l) => s + l.baseCents, 0) }
  })
  return groups.sort((a, b) => (a.categoryId === null ? 1 : 0) - (b.categoryId === null ? 1 : 0) || b.baseCents - a.baseCents || a.name.localeCompare(b.name))
}

/* ---------------- everyday budgets ---------------- */

export type BudgetLine = {
  id: string; name: string; emoji: string; nowCents: number; avgCents: number; months: number
  overMonths: number; reason: string; suggestCents: number
}

/**
 * For each category with a budget or some spending: what was spent a month, how often it went over the budget, and a suggested budget
 * (the average rounded up to the next €10, the average of the three busiest months, or today's budget). Bills and fees are not counted here.
 */
export function budgetLines(cats: Category[], rows: SummaryRow[], now: Date, base: number, basis: Basis): BudgetLine[] {
  const n = monthsOfData(now, base)
  const per = new Map<string, number[]>()
  for (const r of rows) {
    if (r.is_bill || !r.category_id || r.month > n) continue
    const a = per.get(r.category_id) ?? Array<number>(12).fill(0)
    a[r.month - 1] += r.total_cents; per.set(r.category_id, a)
  }
  const out: BudgetLine[] = []
  for (const c of cats) {
    const months = (per.get(c.id) ?? Array<number>(12).fill(0)).slice(0, n)
    const total = months.reduce((s, v) => s + v, 0)
    if (c.archived || (c.budget_cents <= 0 && total <= 0)) continue
    const avg = total / n
    const top = [...months].sort((a, b) => b - a).slice(0, 3), topAvg = top.reduce((s, v) => s + v, 0) / top.length
    const over = c.budget_cents > 0 ? months.filter(v => v > c.budget_cents).length : 0
    const reason = total <= 0 ? 'Nothing spent yet'
      : c.budget_cents <= 0 ? 'No budget yet'
      : over > 0 ? `Over budget in ${over} of ${n} months`
      : avg >= c.budget_cents * 0.95 ? 'Close to budget' : 'Under budget all year'
    const suggest = total <= 0 || basis === 'current' ? c.budget_cents : roundUp(basis === 'busiest' ? topAvg : avg, 1000)
    out.push({ id: c.id, name: c.name, emoji: c.emoji, nowCents: c.budget_cents, avgCents: Math.round(avg), months: n, overMonths: over, reason, suggestCents: suggest })
  }
  return out.sort((a, b) => b.avgCents - a.avgCents || a.name.localeCompare(b.name))
}

/* ---------------- the plan ---------------- */

/** What the family changed on top of the suggestion. Nothing is saved to the database until the plan is used. */
export type PlanState = {
  pct: number; basis: Basis
  fee: Record<string, number>      // line key → the whole-year amount the family typed
  due: Record<string, number>      // line key → the month it falls due
  out: string[]                    // line keys left out of the plan
  budget: Record<string, number>   // category id → the monthly budget the family typed
}
export const freshPlan = (): PlanState => ({ pct: 0, basis: 'average', fee: {}, due: {}, out: [], budget: {} })

/** The twelve months of the plan: the everyday budgets each month and every bill or fee in the month it falls due. */
export function planMonths(lines: { dueMonths: number[]; cents: number }[], everydayMonthly: number): { month: number; everyday: number; bills: number }[] {
  return Array.from({ length: 12 }, (_, i) => ({
    month: i + 1, everyday: everydayMonthly,
    bills: lines.reduce((s, l) => s + (l.dueMonths.includes(i + 1) ? Math.round(l.cents / l.dueMonths.length) : 0), 0),
  }))
}

export type PlanChanges = {
  budgets: { id: string; name: string; cents: number }[]
  bills: { id: string; name: string; amount_cents?: number; due_month?: number }[]
  newBills: { name: string; category_id: string | null; amount_cents: number; times_per_year: 1; due_month: number; due_day: number }[]
}

/** What using the plan writes: the budgets that differ from today's, bills whose amount or month changed, and a new yearly bill for each annual fee. */
export function planChanges(lines: FeeLine[], budgets: BudgetLine[], st: PlanState): PlanChanges {
  const out = new Set(st.out)
  const ch: PlanChanges = { budgets: [], bills: [], newBills: [] }
  for (const b of budgets) {
    const cents = st.budget[b.id] ?? b.suggestCents
    if (cents !== b.nowCents) ch.budgets.push({ id: b.id, name: b.name, cents })
  }
  for (const l of lines) {
    if (out.has(l.key)) continue
    const cents = planFee(l, st.pct, st.fee[l.key]), month = st.due[l.key] ?? l.dueMonths[0]
    if (l.kind === 'bill') {
      const amountChanged = cents !== l.baseCents, monthChanged = l.times === 1 && st.due[l.key] !== undefined && month !== l.dueMonths[0]
      if (amountChanged || monthChanged) ch.bills.push({ id: l.billId!, name: l.name, ...(amountChanged ? { amount_cents: Math.round(cents / l.times) } : {}), ...(monthChanged ? { due_month: month } : {}) })
    } else if (cents > 0) {
      ch.newBills.push({ name: l.name, category_id: l.categoryId, amount_cents: cents, times_per_year: 1, due_month: month, due_day: Math.min(Math.max(l.dueDay, 1), 31) })
    }
  }
  return ch
}
