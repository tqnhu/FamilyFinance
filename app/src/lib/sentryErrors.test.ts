import { describe, expect, it } from 'vitest'
import { acceptedSeries, buildWeeks, lastFullWeeks, sameSecret, weekStart } from '../../../supabase/functions/sentry-errors/logic'

describe('sentry-errors: weeks', () => {
  it('finds the Monday of a week, from a date or a timestamp', () => {
    expect(weekStart('2026-12-10')).toBe('2026-12-07')
    expect(weekStart('2026-12-07')).toBe('2026-12-07')
    expect(weekStart('2026-12-13')).toBe('2026-12-07')
    expect(weekStart('2026-12-06T23:59:59Z')).toBe('2026-11-30')
    expect(weekStart('nonsense')).toBe('')
  })
  it('lists only complete weeks, oldest first, never the running one', () => {
    expect(lastFullWeeks('2026-12-10', 3)).toEqual(['2026-11-16', '2026-11-23', '2026-11-30'])
    expect(lastFullWeeks('2026-12-07', 1)).toEqual(['2026-11-30'])
  })
})

describe('sentry-errors: reading the answer', () => {
  const stats = {
    intervals: ['2026-11-30T00:00:00Z', '2026-12-01T00:00:00Z', '2026-12-07T00:00:00Z'],
    groups: [
      { by: { outcome: 'accepted' }, series: { 'sum(quantity)': [2, 1, 9] } },
      { by: { outcome: 'filtered' }, series: { 'sum(quantity)': [50, 50, 50] } },
    ],
  }
  it('counts only accepted errors', () => {
    expect(acceptedSeries(stats)?.counts).toEqual([2, 1, 9])
  })
  it('refuses a shape it does not know', () => {
    expect(acceptedSeries(null)).toBeNull()
    expect(acceptedSeries({ intervals: [1], groups: [] })).toBeNull()
    expect(acceptedSeries({ intervals: ['2026-11-30T00:00:00Z'], groups: [{ by: { outcome: 'accepted' }, series: {} }] })).toBeNull()
  })
  it('adds daily counts into complete weeks and counts new issues; the running week is dropped', () => {
    const rows = buildWeeks(['2026-11-23', '2026-11-30'], acceptedSeries(stats)!, ['2026-12-02T10:00:00Z', '2026-12-02T11:00:00Z', '2026-11-24T08:00:00Z', '2026-12-08T08:00:00Z'])
    expect(rows).toEqual([{ week: '2026-11-23', errors: 0, new_issues: 1 }, { week: '2026-11-30', errors: 3, new_issues: 2 }])
  })
  it('gives a quiet week as zeros, not as missing', () => {
    expect(buildWeeks(['2026-11-16'], { intervals: [], counts: [] }, [])).toEqual([{ week: '2026-11-16', errors: 0, new_issues: 0 }])
  })
})

describe('sentry-errors: the shared secret', () => {
  it('accepts only the exact secret, and never an empty one', () => {
    expect(sameSecret('abc123', 'abc123')).toBe(true)
    expect(sameSecret('abc123', 'abc124')).toBe(false)
    expect(sameSecret('abc', 'abcd')).toBe(false)
    expect(sameSecret('', '')).toBe(false)
  })
})
