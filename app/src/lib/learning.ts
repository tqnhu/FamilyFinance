/** Short things to read that help a family learn about money. They state facts and never ask anything. */
import { euroTidy } from './money'
import { isSeparateBill } from './expense'
import type { Category, Expense } from './types'

export type Note = { title: string; text: string }

export const PARENT_NOTES: Note[] = [
  { title: 'Money note', text: 'A small amount saved every week adds up. €5 a week is €260 in a year.' },
  { title: 'Money note', text: 'Looking at spending once a week makes surprises at the end of the month less likely.' },
  { title: 'Money note', text: 'Yearly costs are easier to carry when a twelfth is set aside each month.' },
  { title: 'Money note', text: 'A shopping list made at home helps keep groceries close to the plan.' },
  { title: 'Money note', text: 'Money set aside for surprises means a broken appliance does not upset the whole month.' },
  { title: 'Money note', text: 'A subscription of €10 a month costs €120 a year.' },
]

export const CHILD_NOTES: Note[] = [
  { title: 'Good to know', text: 'Saving a little first, then spending what is left, helps a goal grow steadily.' },
  { title: 'Good to know', text: 'A need is something we cannot do without. A want is something nice to have.' },
  { title: 'Good to know', text: '€2 saved every week is €104 after one year.' },
  { title: 'Good to know', text: 'Waiting a few days before buying shows whether something is still wanted.' },
  { title: 'Good to know', text: 'Money can be spent, saved or given. Each jar has its own job.' },
]

/** One note per week, the same for everyone in the family on any day of that week. */
export function noteOfWeek(notes: Note[], now = new Date()): Note {
  const week = Math.floor((now.getTime() / 86_400_000 + 3) / 7) // weeks start on Monday
  return notes[week % notes.length]
}

export type Stage = 1 | 2 | 3

/** How a savings goal's plant has grown: a sprout, a young plant from a third, in bloom when full. */
export const goalStage = (saved: number, target: number): Stage => (target > 0 && saved >= target ? 3 : target > 0 && saved / target >= 1 / 3 ? 2 : 1)

/** The month's plant on Home: it compares the share of the budget spent with the share of the month gone. `daysGone` includes today. */
export function monthPlant(spent: number, budget: number, daysGone: number, daysInMonth: number): { stage: Stage; caption: string } {
  const over = spent > budget
  if (over) return { stage: 1, caption: 'Over budget this month. Next month is a fresh start.' }
  if (daysGone >= daysInMonth) return { stage: 3, caption: 'This month stayed inside its budget.' }
  if (spent / budget - daysGone / daysInMonth > 0.15) return { stage: 2, caption: 'Spending is running ahead of the days.' }
  return { stage: 3, caption: 'Spending is keeping pace with the days.' }
}

/** What a category has left once a new expense is saved. */
export function leftAfter(budget: number, spent: number, adding: number): string {
  const left = budget - spent - adding
  return left >= 0 ? `${euroTidy(left)} left of ${euroTidy(budget)}.` : `${euroTidy(-left)} over the ${euroTidy(budget)} budget.`
}

type Row = Pick<Expense, 'amount_cents' | 'category_id' | 'bill_id' | 'monthly_fee' | 'annual_fee'>

/** Two plain sentences on how everyday spending moved against the month before. null when there is nothing to compare. */
export function whatChanged(cur: Row[], prev: Row[], cats: Pick<Category, 'id' | 'name'>[], prevName: string, soFar: boolean): string | null {
  const everyday = (xs: Row[]) => xs.filter(x => !isSeparateBill(x))
  const c = everyday(cur), p = everyday(prev)
  if (!p.length || !c.length) return null
  const by = new Map<string | null, number>()
  for (const x of c) by.set(x.category_id, (by.get(x.category_id) ?? 0) + x.amount_cents)
  for (const x of p) by.set(x.category_id, (by.get(x.category_id) ?? 0) - x.amount_cents)
  const total = [...by.values()].reduce((s, v) => s + v, 0)
  const moved = (d: number) => `${euroTidy(Math.abs(d))} ${d > 0 ? 'higher' : 'lower'}`
  const first = total === 0 ? `Spending matched ${prevName}${soFar ? ' so far' : ''}.` : `Spending is ${moved(total)} than in ${prevName}${soFar ? ' so far' : ''}.`
  const [id, d] = [...by.entries()].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0]
  const name = cats.find(x => x.id === id)?.name ?? 'Uncategorised'
  return d === 0 ? first : `${first} The biggest change is ${name}: ${moved(d)}.`
}
