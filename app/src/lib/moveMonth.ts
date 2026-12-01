/**
 * Moving expenses to another month (the date really changes). Rules:
 * the day is kept; a month without that day gets its last day; the result is never later than today; only the current month and
 * up to 24 months back are offered. All dates are ISO strings (YYYY-MM-DD) and months are keys (YYYY-MM), so there is no time zone.
 */

export const MOVE_BACK_MONTHS = 24

const pad = (n: number) => String(n).padStart(2, '0')
const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] // our own, so every browser writes Sep the same way

/** "31 Oct" or "31 Oct 2026". */
export const shortDate = (iso: string, withYear = false) => `${Number(iso.slice(8, 10))} ${SHORT[Number(iso.slice(5, 7)) - 1]}${withYear ? ` ${iso.slice(0, 4)}` : ''}`
const daysIn = (y: number, m: number) => new Date(y, m, 0).getDate() // m is 1 to 12

export const monthOfDate = (iso: string) => iso.slice(0, 7)

/** "September 2026" for a month key. */
export const monthName = (key: string) => new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, 1).toLocaleDateString('en-IE', { month: 'long', year: 'numeric' })

/** The date this day would have in that month: the same day, or the month's last day, and never after today. */
export function moveToMonth(iso: string, key: string, todayIso: string): string {
  const y = Number(key.slice(0, 4)), m = Number(key.slice(5, 7))
  const day = Math.min(Number(iso.slice(8, 10)), daysIn(y, m))
  const result = `${key}-${pad(day)}`
  return result > todayIso ? todayIso : result
}

/** The months offered, this month first, then back. A month in the future is never offered. */
export function monthChoices(todayIso: string, count = MOVE_BACK_MONTHS): { key: string; label: string }[] {
  const y = Number(todayIso.slice(0, 4)), m = Number(todayIso.slice(5, 7))
  return Array.from({ length: count + 1 }, (_, i) => {
    const d = new Date(y, m - 1 - i, 1)
    const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
    return { key, label: monthName(key) }
  })
}

/** The month right after today's: shown greyed out in the picker, so it is clear why it cannot be chosen. */
export function nextMonthKey(todayIso: string): string {
  const d = new Date(Number(todayIso.slice(0, 4)), Number(todayIso.slice(5, 7)), 1)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
}

/** An exact date typed in the sheet: it has to be a real date inside the chosen month and not in the future. */
export function dateProblem(iso: string, key: string, todayIso: string): string | null {
  const real = /^\d{4}-\d{2}-\d{2}$/.test(iso) && Number(iso.slice(8, 10)) >= 1 && Number(iso.slice(8, 10)) <= daysIn(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)))
  if (!real) return 'Enter a date.'
  if (monthOfDate(iso) !== key) return `The date has to be in ${monthName(key)}.`
  if (iso > todayIso) return 'The date cannot be in the future.'
  return null
}

/** "31 Oct → 30 Sep" (the year is added when it differs between the two, or from this year). */
export function describeShift(from: string, to: string): string {
  const withYear = from.slice(0, 4) !== to.slice(0, 4)
  return `${shortDate(from, withYear)} → ${shortDate(to, withYear)}`
}

export type Move = { id: string; from: string; to: string }

/** What each expense would become. `oneDate` gives them all the same date instead (it must already be valid). Expenses that would not change are left out. */
export function planMoves(items: { id: string; spent_on: string }[], key: string, todayIso: string, oneDate?: string): Move[] {
  const moves: Move[] = []
  for (const x of items) {
    const to = oneDate ?? moveToMonth(x.spent_on, key, todayIso)
    if (to !== x.spent_on) moves.push({ id: x.id, from: x.spent_on, to })
  }
  return moves
}

/** One request can set one date on many rows: the moves grouped by the date they get. */
export function groupBy(moves: Move[], pick: (m: Move) => string): Map<string, string[]> {
  const by = new Map<string, string[]>()
  for (const m of moves) by.set(pick(m), [...(by.get(pick(m)) ?? []), m.id])
  return by
}
