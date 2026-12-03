import { isSeparateBill } from './expense'
import type { Expense } from './types'

type Row = Pick<Expense, 'amount_cents' | 'spent_on' | 'bill_id' | 'monthly_fee' | 'annual_fee'>

/** Everyday spending (yearly bills and annual fees left out) from the 1st up to and including `throughDay` of the month the rows belong to. */
export function everydayThrough(rows: Row[], throughDay: number): number {
  return rows.filter(x => !isSeparateBill(x) && Number(x.spent_on.slice(8, 10)) <= throughDay).reduce((s, x) => s + x.amount_cents, 0)
}

export const ordinal = (n: number) => {
  const r = n % 100
  if (r >= 11 && r <= 13) return `${n}th`
  return `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'}`
}

/** How the month being viewed compares with the one before it. For the current month both are counted up to today, so the comparison is fair. */
export function compareMonths(thisRows: Row[], lastRows: Row[], viewed: Date, today: Date) {
  const current = viewed.getFullYear() === today.getFullYear() && viewed.getMonth() === today.getMonth()
  const day = current ? today.getDate() : 31
  const prev = new Date(viewed.getFullYear(), viewed.getMonth() - 1, 1)
  const name = (d: Date) => d.toLocaleDateString('en-IE', { month: 'short' })
  return {
    day, current,
    thisCents: everydayThrough(thisRows, day), lastCents: everydayThrough(lastRows, day),
    thisLabel: current ? `${name(viewed)} so far` : name(viewed),
    lastLabel: current ? `${name(prev)}, to the ${ordinal(day)}` : name(prev),
  }
}
