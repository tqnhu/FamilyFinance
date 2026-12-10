// The parts of sentry-errors that need neither Deno nor the network, so the app's unit tests can run them.
// Everything here works on COUNTS and dates only. No error title, message, user or URL ever passes through.

export type WeekRow = { week: string; errors: number; new_issues: number }

const DAY = 86400000
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10)

/** The Monday (UTC) of the week a date or timestamp falls in, as YYYY-MM-DD. */
export function weekStart(when: string): string {
  const t = Date.parse(when.length === 10 ? when + 'T00:00:00Z' : when)
  if (Number.isNaN(t)) return ''
  const d = new Date(t)
  return isoDay(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - ((d.getUTCDay() + 6) % 7) * DAY)
}

/** The Mondays of the last n COMPLETE weeks before today, oldest first. The running week is left out: it is not finished. */
export function lastFullWeeks(today: string, n: number): string[] {
  const thisMonday = Date.parse(weekStart(today) + 'T00:00:00Z')
  return Array.from({ length: n }, (_, i) => isoDay(thisMonday - (n - i) * 7 * DAY))
}

/** Sentry's stats_v2 answer for one outcome: a daily series. Returns the daily counts of accepted errors, or null if the shape is unexpected. */
export function acceptedSeries(stats: unknown): { intervals: string[]; counts: number[] } | null {
  const s = stats as { intervals?: unknown; groups?: unknown } | null
  if (!s || !Array.isArray(s.intervals) || !Array.isArray(s.groups)) return null
  const intervals = s.intervals.filter((x): x is string => typeof x === 'string')
  if (intervals.length !== s.intervals.length) return null
  const counts = intervals.map(() => 0)
  for (const g of s.groups as { by?: { outcome?: string }; series?: Record<string, unknown> }[]) {
    if (g?.by?.outcome !== 'accepted') continue
    const arr = g.series?.['sum(quantity)']
    if (!Array.isArray(arr)) return null
    arr.forEach((v, i) => { if (i < counts.length && typeof v === 'number' && Number.isFinite(v)) counts[i] += v })
  }
  return { intervals, counts }
}

/** Errors per week and issues first seen per week, for the given complete weeks. */
export function buildWeeks(weeks: string[], series: { intervals: string[]; counts: number[] }, firstSeen: string[]): WeekRow[] {
  const rows = new Map<string, WeekRow>(weeks.map(w => [w, { week: w, errors: 0, new_issues: 0 }]))
  series.intervals.forEach((t, i) => { const r = rows.get(weekStart(t)); if (r) r.errors += Math.round(series.counts[i]) })
  for (const t of firstSeen) { const r = rows.get(weekStart(t)); if (r) r.new_issues += 1 }
  return weeks.map(w => rows.get(w)!)
}

/** Compares two secrets without stopping at the first different character. */
export function sameSecret(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}
