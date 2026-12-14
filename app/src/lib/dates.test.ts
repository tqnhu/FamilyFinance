import { describe, expect, it } from 'vitest'
import { friendlyDate } from './dates'

const now = new Date(2026, 11, 14, 15, 0)

describe('friendlyDate', () => {
  it('names today, yesterday and tomorrow', () => {
    expect(friendlyDate('2026-12-14', now)).toBe('Today')
    expect(friendlyDate('2026-12-13', now)).toBe('Yesterday')
    expect(friendlyDate('2026-12-15', now)).toBe('Tomorrow')
  })
  it('shows weekday and day for this year', () => {
    expect(friendlyDate('2026-12-06', now)).toBe('Sun, 6 Dec')
  })
  it('adds the year for other years', () => {
    expect(friendlyDate('2025-03-15', now)).toBe('15 Mar 2025')
  })
  it('leaves anything else alone', () => {
    expect(friendlyDate('soon', now)).toBe('soon')
    expect(friendlyDate('2026-02-31', now)).toBe('2026-02-31')
  })
})
