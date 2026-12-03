import { dueDates, isMonthlyBill, type Bill } from './bills'

export type PlanMonth = { key: string; label: string; everydayCents: number; billsCents: number; items: { name: string; cents: number }[] }

/**
 * The twelve months from `start` and what the plan expects in each: the everyday budgets (the same every month) plus the yearly,
 * half-yearly and quarterly bills in the month each falls due. Monthly bills are left out: they already sit inside the budgets.
 */
export function planYear(bills: Bill[], everydayMonthlyCents: number, start: Date): PlanMonth[] {
  const live = bills.filter(b => !b.archived && !isMonthlyBill(b))
  const out: PlanMonth[] = []
  for (let i = 0; i < 12; i++) {
    const d = new Date(start.getFullYear(), start.getMonth() + i, 1)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    const items = live.flatMap(b => dueDates(b, d.getFullYear()).filter(x => x.slice(0, 7) === key).map(() => ({ name: b.name, cents: b.amount_cents })))
    out.push({ key, label: d.toLocaleDateString('en-IE', { month: 'short' }), everydayCents: everydayMonthlyCents, billsCents: items.reduce((s, x) => s + x.cents, 0), items })
  }
  return out
}

/** The heaviest month (the first one on a tie), or null when there is nothing planned. */
export function heaviest(months: PlanMonth[]): PlanMonth | null {
  let best: PlanMonth | null = null
  for (const m of months) if (!best || m.everydayCents + m.billsCents > best.everydayCents + best.billsCents) best = m
  return best && best.everydayCents + best.billsCents > 0 ? best : null
}
