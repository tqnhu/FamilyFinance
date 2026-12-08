import { describe, expect, it } from 'vitest'
import { budgetLines, feeLines, freshPlan, groupFees, monthsOfData, planChanges, planFee, planMonths, planYears, roundUp } from './nextYear'
import type { Bill, Payment } from './bills'
import type { Category } from './types'
import type { SummaryRow } from './year'

const bill = (name: string, cents: number, times: 1 | 2 | 4 | 12, month: number, o: Partial<Bill> = {}): Bill =>
  ({ id: name, name, category_id: null, amount_cents: cents, times_per_year: times, due_month: month, due_day: 14, archived: false, created_at: '2026-01-01', ...o })
const paid = (b: string, cents: number, on: string): Payment => ({ id: b + on, bill_id: b, due_on: on, expense_id: 'e' + on, expenses: { amount_cents: cents, spent_on: on } })
const cat = (id: string, name: string, budget: number, o: Partial<Category> = {}): Category => ({ id, name, emoji: '•', budget_cents: budget, archived: false, ...o } as Category)
const row = (month: number, category_id: string | null, total_cents: number, is_bill = false): SummaryRow => ({ month, category_id, is_bill, total_cents })

describe('next year: which year, how many months', () => {
  it('learns from the year that just ended in January to March, from this year after that', () => {
    expect(planYears(new Date(2027, 1, 10))).toEqual({ base: 2026, plan: 2027 })
    expect(planYears(new Date(2026, 3, 1))).toEqual({ base: 2026, plan: 2027 })
    expect(planYears(new Date(2026, 11, 8))).toEqual({ base: 2026, plan: 2027 })
  })
  it('counts twelve months for a finished year and the months so far otherwise', () => {
    expect(monthsOfData(new Date(2027, 1, 1), 2026)).toBe(12)
    expect(monthsOfData(new Date(2026, 8, 20), 2026)).toBe(9) // 20 September: September counts
    expect(monthsOfData(new Date(2026, 8, 3), 2026)).toBe(8)  // 3 September: not yet
    expect(monthsOfData(new Date(2026, 3, 2), 2026)).toBe(3)
  })
  it('rounds up to the next step', () => { expect(roundUp(74200, 1000)).toBe(75000); expect(roundUp(75000, 1000)).toBe(75000) })
})

describe('next year: yearly fees and bills', () => {
  const bills = [bill('Car insurance', 62000, 1, 3, { category_id: 't' }), bill('Water', 5000, 4, 1), bill('Stream', 1299, 12, 1), bill('Old', 9999, 1, 5, { archived: true }), bill('Gym', 24000, 1, 11)]
  const pays = [paid('Car insurance', 61000, '2026-03-14'), paid('Water', 4800, '2026-01-10'), paid('Water', 5200, '2026-04-10'), paid('Car insurance', 99999, '2025-03-14')]
  const fee = (note: string | null, cents: number, on: string, c: string | null = null, bill_id: string | null = null) => ({ note, amount_cents: cents, spent_on: on, category_id: c, bill_id })

  it('takes what each bill paid in the base year, or its set amount when nothing was paid, and leaves monthly and ended bills out', () => {
    const l = feeLines(bills, pays, [], 2026)
    expect(l.map(x => x.name)).toEqual(['Water', 'Car insurance', 'Gym'])
    expect(l.find(x => x.name === 'Car insurance')!.baseCents).toBe(61000) // the 2025 payment is not counted
    expect(l.find(x => x.name === 'Water')!.baseCents).toBe(10000)
    expect(l.find(x => x.name === 'Gym')!.baseCents).toBe(24000)       // nothing paid yet: the set amount
    expect(l.find(x => x.name === 'Water')!.dueMonths).toEqual([1, 4, 7, 10])
  })
  it('adds annual-fee expenses by name, skips the ones that belong to a bill or share a bill name', () => {
    const l = feeLines(bills, [], [fee('Bank card', 3600, '2026-01-05'), fee('bank  card', 400, '2026-06-02'), fee('Gym', 5000, '2026-02-01'), fee('Linked', 100, '2026-02-01', null, 'x'), fee(null, 900, '2026-09-09')], 2026)
    const card = l.find(x => x.kind === 'fee' && x.name === 'bank  card')!
    expect(card.baseCents).toBe(4000); expect(card.dueMonths).toEqual([6]); expect(card.key).toBe('fee:bank card')
    expect(l.filter(x => x.kind === 'fee').map(x => x.name).sort()).toEqual(['Annual fee', 'bank  card'])
  })
  it('suggests last year plus a percentage in whole euros, unless the family typed an amount', () => {
    const [car] = feeLines([bills[0]], pays, [], 2026)
    expect(planFee(car, 0)).toBe(61000); expect(planFee(car, 3)).toBe(62800); expect(planFee(car, 3, 64000)).toBe(64000)
  })
  it('groups by category, the dearest first and Uncategorised last', () => {
    const l = feeLines(bills, pays, [], 2026)
    const g = groupFees(l, [{ id: 't', name: 'Transport', emoji: '🚗' }])
    expect(g.map(x => x.name)).toEqual(['Transport', 'Uncategorised']); expect(g[0].baseCents).toBe(61000); expect(g[1].lines).toHaveLength(2)
  })
})

describe('next year: everyday budgets', () => {
  const cats = [cat('g', 'Groceries', 70000), cat('e', 'Eating out', 20000), cat('n', 'New', 0), cat('z', 'Zero', 5000), cat('a', 'Gone', 1000, { archived: true })]
  const rows: SummaryRow[] = [
    ...Array.from({ length: 12 }, (_, i) => row(i + 1, 'g', i < 9 ? 80000 : 60000)), // over 700 in 9 months
    ...Array.from({ length: 12 }, (_, i) => row(i + 1, 'e', 15500)),
    row(5, 'n', 12000), row(2, 'g', 99999, true), row(3, null, 5000),
  ]
  const now = new Date(2027, 1, 1) // base 2026, all twelve months
  it('says how often a budget was exceeded and suggests the average rounded up to €10', () => {
    const b = budgetLines(cats, rows, now, 2026, 'average')
    const g = b.find(x => x.id === 'g')!, e = b.find(x => x.id === 'e')!
    expect(g.overMonths).toBe(9); expect(g.reason).toBe('Over budget in 9 of 12 months'); expect(g.avgCents).toBe(75000); expect(g.suggestCents).toBe(75000)
    expect(e.reason).toBe('Under budget all year'); expect(e.suggestCents).toBe(16000)
    expect(b.map(x => x.id)).toEqual(['g', 'e', 'n', 'z']) // no archived one, bills and uncategorised spending are not counted
  })
  it('handles a category without a budget and a budget without spending', () => {
    const b = budgetLines(cats, rows, now, 2026, 'average')
    const n = b.find(x => x.id === 'n')!, z = b.find(x => x.id === 'z')!
    expect(n.reason).toBe('No budget yet'); expect(n.suggestCents).toBe(1000) // 120 / 12 = 10
    expect(z.reason).toBe('Nothing spent yet'); expect(z.suggestCents).toBe(5000) // keeps today's budget
  })
  it('can base the suggestion on the three busiest months or on today\'s budget', () => {
    expect(budgetLines(cats, rows, now, 2026, 'busiest').find(x => x.id === 'g')!.suggestCents).toBe(80000)
    expect(budgetLines(cats, rows, now, 2026, 'current').find(x => x.id === 'g')!.suggestCents).toBe(70000)
  })
  it('only counts the months so far in the current year', () => {
    const b = budgetLines(cats, rows, new Date(2026, 5, 20), 2026, 'average').find(x => x.id === 'e')!
    expect(b.months).toBe(6); expect(b.avgCents).toBe(15500)
  })
})

describe('next year: the plan', () => {
  it('puts each bill in the month it falls due, spreading a bill over its months', () => {
    const m = planMonths([{ dueMonths: [3], cents: 64000 }, { dueMonths: [1, 4, 7, 10], cents: 20000 }], 200000)
    expect(m).toHaveLength(12); expect(m[2].bills).toBe(64000); expect(m[0].bills).toBe(5000); expect(m[1].bills).toBe(0); expect(m[2].everyday).toBe(200000)
  })
  const bills = [bill('Car insurance', 62000, 1, 3, { category_id: 't' }), bill('Water', 5000, 4, 1)]
  const lines = feeLines(bills, [paid('Car insurance', 62000, '2026-03-14')], [{ note: 'Bank card', amount_cents: 3600, spent_on: '2026-01-05', category_id: null }], 2026)
  const budgets = budgetLines([cat('g', 'Groceries', 70000), cat('k', 'Kids', 22000)], [...Array.from({ length: 12 }, (_, i) => row(i + 1, 'g', 74200)), ...Array.from({ length: 12 }, (_, i) => row(i + 1, 'k', 21500))], new Date(2027, 1, 1), 2026, 'average')
  it('writes nothing when nothing differs from today', () => {
    const c = planChanges(lines.filter(l => l.kind === 'bill'), budgets.filter(b => b.id === 'k').map(b => ({ ...b, suggestCents: b.nowCents })), freshPlan())
    expect(c).toEqual({ budgets: [], bills: [], newBills: [] })
  })
  it('lists the budgets that move, the bills that changed and a new yearly bill for each annual fee', () => {
    const st = { ...freshPlan(), fee: { 'bill:Car insurance': 64000 }, due: { 'fee:bank card': 2 } }
    const c = planChanges(lines, budgets, st)
    expect(c.budgets).toEqual([{ id: 'g', name: 'Groceries', cents: 75000 }, { id: 'k', name: 'Kids', cents: 22000 }].filter(b => b.id === 'g')) // Kids stays at 220
    expect(c.bills).toEqual([{ id: 'Car insurance', name: 'Car insurance', amount_cents: 64000 }])
    expect(c.newBills).toEqual([{ name: 'Bank card', category_id: null, amount_cents: 3600, times_per_year: 1, due_month: 2, due_day: 5 }])
  })
  it('leaves out what the family left out and spreads a typed budget', () => {
    const st = { ...freshPlan(), out: ['bill:Car insurance', 'fee:bank card'], budget: { g: 71000 } }
    const c = planChanges(lines, budgets, st)
    expect(c.bills).toEqual([]); expect(c.newBills).toEqual([]); expect(c.budgets[0]).toEqual({ id: 'g', name: 'Groceries', cents: 71000 })
  })
  it('turns a quarterly bill\'s year amount back into one payment', () => {
    const w = feeLines([bills[1]], [], [], 2026)
    const c = planChanges(w, [], { ...freshPlan(), fee: { 'bill:Water': 24000 } })
    expect(c.bills).toEqual([{ id: 'Water', name: 'Water', amount_cents: 6000 }])
  })
})
