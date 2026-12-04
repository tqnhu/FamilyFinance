import { describe, expect, it } from 'vitest'
import { CHILD_NOTES, PARENT_NOTES, goalStage, leftAfter, monthPlant, noteOfWeek, whatChanged } from './learning'

const row = (category_id: string, amount_cents: number, o = {}) => ({ category_id, amount_cents, bill_id: null, monthly_fee: false, annual_fee: false, ...o })
const cats = [{ id: 'g', name: 'Groceries' }, { id: 'e', name: 'Eating out' }]

describe('notes', () => {
  it('never ask a question', () => {
    for (const n of [...PARENT_NOTES, ...CHILD_NOTES]) expect(n.title + n.text).not.toContain('?')
  })
  it('stay the same through a week and change the next', () => {
    const mon = new Date('2026-11-30T09:00:00Z'), sun = new Date('2026-12-06T21:00:00Z'), next = new Date('2026-12-07T09:00:00Z')
    expect(noteOfWeek(PARENT_NOTES, mon)).toBe(noteOfWeek(PARENT_NOTES, sun))
    expect(noteOfWeek(PARENT_NOTES, next)).not.toBe(noteOfWeek(PARENT_NOTES, mon))
  })
})

describe('plants', () => {
  it('grow with a goal', () => {
    expect([goalStage(0, 900), goalStage(299, 900), goalStage(300, 900), goalStage(899, 900), goalStage(900, 900)]).toEqual([1, 1, 2, 2, 3])
  })
  it('follow the pace of the month', () => {
    expect(monthPlant(100, 1000, 3, 30).stage).toBe(3)
    expect(monthPlant(600, 1000, 3, 30).stage).toBe(2)
    expect(monthPlant(1001, 1000, 3, 30).stage).toBe(1)
    expect(monthPlant(900, 1000, 30, 30).caption).toMatch(/inside its budget/)
  })
})

describe('leftAfter', () => {
  it('says what is left or how far over', () => {
    expect(leftAfter(60000, 38800, 2480)).toContain('left of')
    expect(leftAfter(1000, 900, 300)).toContain('over the')
  })
})

describe('whatChanged', () => {
  it('names the total and the biggest mover, also one that stopped completely', () => {
    const s = whatChanged([row('g', 5000)], [row('g', 4000), row('e', 6000)], cats, 'October', false)
    expect(s).toMatch(/lower than in October\./)
    expect(s).toContain('Eating out')
  })
  it('leaves yearly bills out and says so far for the running month', () => {
    const s = whatChanged([row('g', 5000), row('g', 99999, { annual_fee: true })], [row('g', 4000)], cats, 'October', true)
    expect(s).toMatch(/higher than in October so far/)
  })
  it('is silent with nothing to compare', () => {
    expect(whatChanged([row('g', 1)], [], cats, 'October', false)).toBeNull()
    expect(whatChanged([], [row('g', 1)], cats, 'October', false)).toBeNull()
  })
})
