import { describe, expect, it } from 'vitest'
import { ambiguousAmountHint, euroTidy, monthStart, nextMonthStart, parseEuro } from './money'
import { estimate, neededPerWeek } from './goals'
import type { Category, Expense } from './types'
import { looksAnnual } from './csv'
import { classify, buildHistory, CATEGORY_NAMES, STARTER_RULES, learnedSuggestions, normalizeText, patternFromNote, ruleMatches, type Rule } from './classify'
import { checkRule } from './rules'
import { applyBatches, tidyCandidates, undoBatches } from './tidy'
import { pieLayout } from './pie'
import { NO_TAG_CHOICE, describeChoice, filterByTags, splitChoice, toggleChoice } from './tagfilter'
import { budgetHint } from './budget'
import { readChart } from './chartChoice'
import { compareMonths, everydayThrough, ordinal } from './compare'
import { breakdown, monthWindows, splitForComparison, tenths, yearBreakdown } from './breakdown'
import { flowLayout } from './flow'

describe('parseEuro', () => {
  it('accepts dot and comma decimals', () => { expect(parseEuro('12.5')).toBe(1250); expect(parseEuro('12,50')).toBe(1250) })
  it('rounds to whole cents without float errors', () => { expect(parseEuro('0.07')).toBe(7); expect(parseEuro('19.99')).toBe(1999) })
  it('rejects zero, negatives and junk', () => { for (const v of ['0', '-3', 'abc', '', ' ']) expect(parseEuro(v)).toBeNull() })
  it('reads thousands separators', () => {
    expect(parseEuro('1.234,50')).toBe(123450); expect(parseEuro('1,234.50')).toBe(123450)
    expect(parseEuro('1.000.000')).toBe(100000000); expect(parseEuro('1,000,000')).toBe(100000000)
    expect(parseEuro('1000')).toBe(100000); expect(parseEuro(' 7 ')).toBe(700)
  })
  it('refuses "1,000" and "1.000" instead of guessing one euro or one thousand', () => {
    for (const v of ['1,000', '1.000', '12.345', '999,999']) expect(parseEuro(v)).toBeNull()
    expect(parseEuro('0.125')).toBe(13); expect(parseEuro('.5')).toBe(50); expect(parseEuro('5.')).toBe(500)
  })
  it('explains the "1,000" refusal', () => {
    expect(ambiguousAmountHint('1,000')).toBe('Is that €1,000.00 or €1.00? Type 1000 or 1.00.')
    expect(ambiguousAmountHint('12')).toBeNull(); expect(ambiguousAmountHint('1.234,50')).toBeNull(); expect(ambiguousAmountHint('0.125')).toBeNull()
  })
  it('refuses exponent, hex, signs and malformed groups', () => {
    for (const v of ['1e3', '0x10', '+5', '1 000', '1.2.3', '1,00.00', '1.234,5,6', '1.23,456', ',', '.']) expect(parseEuro(v)).toBeNull()
  })
})

describe('month bounds', () => {
  it('covers exactly one month', () => {
    const d = new Date(2026, 11, 15)
    expect(monthStart(d)).toBe('2026-12-01'); expect(nextMonthStart(d)).toBe('2027-01-01')
  })
})

const now = new Date('2026-11-20T12:00:00')
const ago = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString()

describe('estimate', () => {
  it('is null with no savings pace or nothing left to save', () => {
    expect(estimate([], 10000, now)).toBeNull()
    expect(estimate([{ amount_cents: 500, created_at: ago(1) }], 0, now)).toBeNull()
  })
  it('averages over weeks since the first contribution (min 1 week)', () => {
    const e = estimate([{ amount_cents: 1000, created_at: ago(1) }], 5000, now)!
    expect(e.perWeek).toBe(1000); expect(e.weeksLeft).toBe(5)
  })
  it('spreads older money across the window', () => {
    const e = estimate([{ amount_cents: 4000, created_at: ago(28) }], 4000, now)! // 4 weeks ago
    expect(e.perWeek).toBe(1000); expect(e.weeksLeft).toBe(4)
  })
  it('ignores contributions older than 8 weeks', () => {
    expect(estimate([{ amount_cents: 9999, created_at: ago(100) }], 5000, now)).toBeNull()
  })
  it('"what if" extra saving brings the date forward', () => {
    const c = [{ amount_cents: 1000, created_at: ago(1) }]
    const base = estimate(c, 6000, now)!, faster = estimate(c, 6000, now, 1000)!
    expect(faster.date.getTime()).toBeLessThan(base.date.getTime())
    expect(estimate([], 6000, now, 1000)!.weeksLeft).toBe(6) // works even with no history
  })
})

describe('neededPerWeek', () => {
  it('splits what is left over the weeks to the deadline', () => {
    // 20 Nov noon -> end of 18 Dec is 28.5 days (the deadline day itself counts): 7000 / 4.07 weeks
    expect(Math.round(neededPerWeek(7000, '2026-12-18', now)!)).toBe(1719)
  })
  it('is null without a future deadline', () => {
    expect(neededPerWeek(7000, null, now)).toBeNull(); expect(neededPerWeek(7000, '2026-11-01', now)).toBeNull()
  })
})

import { dueDates, dueList, monthlySetAside, upcoming, yearlyCost, type Bill, type Payment } from './bills'
import { niceAxis, yearModel } from './year'

const bill = (o: Partial<Bill> = {}): Bill => ({ id: 'b1', name: 'Car insurance', category_id: null, amount_cents: 62000, times_per_year: 1, due_month: 3, due_day: 15, archived: false, created_at: '2026-01-02T10:00:00Z', ...o })

describe('bill schedule', () => {
  it('yearly: one date', () => expect(dueDates(bill(), 2026)).toEqual(['2026-03-15']))
  it('every 6 months wraps around the year, sorted', () => expect(dueDates(bill({ times_per_year: 2, due_month: 9 }), 2026)).toEqual(['2026-03-15', '2026-09-15']))
  it('quarterly', () => expect(dueDates(bill({ times_per_year: 4, due_month: 2 }), 2026)).toEqual(['2026-02-15', '2026-05-15', '2026-08-15', '2026-11-15']))
  it('monthly gives 12 dates', () => expect(dueDates(bill({ times_per_year: 12, due_month: 1 }), 2026)).toHaveLength(12))
  it('clamps the 31st to short months, and leap years', () => {
    expect(dueDates(bill({ times_per_year: 4, due_month: 2, due_day: 31 }), 2026)).toEqual(['2026-02-28', '2026-05-31', '2026-08-31', '2026-11-30'])
    expect(dueDates(bill({ due_month: 2, due_day: 30 }), 2028)).toEqual(['2028-02-29'])
  })
  it('yearly cost and the monthly amount to put aside', () => {
    expect(yearlyCost(bill())).toBe(62000); expect(monthlySetAside(bill())).toBe(5167)
    expect(yearlyCost(bill({ times_per_year: 4, amount_cents: 9000 }))).toBe(36000)
  })
})

describe('due list and reminders', () => {
  const today = new Date('2026-03-01T12:00:00')
  const paid: Payment = { id: 'p', bill_id: 'b1', due_on: '2026-03-15', expense_id: 'e', expenses: { amount_cents: 60500, spent_on: '2026-03-10' } }
  it('flags upcoming and overdue unpaid dates', () => {
    expect(upcoming([bill()], [], today).map(d => [d.due, d.overdue])).toEqual([['2026-03-15', false]])
    expect(upcoming([bill()], [], new Date('2026-03-20T12:00:00'))[0]).toMatchObject({ overdue: true, days: -5 })
  })
  it('nothing to remind once paid, or when due far away', () => {
    expect(upcoming([bill()], [paid], today)).toEqual([])
    expect(upcoming([bill({ due_month: 9 })], [], today)).toEqual([])
  })
  it('does not call a due date missed if the bill did not exist yet', () => {
    const b = bill({ created_at: '2026-06-10T00:00:00Z' })
    expect(dueList([b], [], 2026, new Date('2026-07-01T12:00:00'))).toEqual([])
  })
  it('keeps paid history of a bill that has ended, but hides its unpaid dates', () => {
    const ended = bill({ archived: true, times_per_year: 2, due_month: 3 })
    const list = dueList([ended], [paid], 2026, today)
    expect(list.map(d => d.due)).toEqual(['2026-03-15'])
  })
  it('sees January reminders in late December', () => {
    const jan = bill({ due_month: 1, due_day: 10 })
    const janPaid: Payment = { id: 'q', bill_id: 'b1', due_on: '2026-01-10', expense_id: 'e2', expenses: null }
    expect(upcoming([jan], [janPaid], new Date('2026-12-28T12:00:00')).map(d => d.due)).toEqual(['2027-01-10'])
    // and this year's January, if it was never paid, is reported as overdue rather than forgotten
    expect(upcoming([jan], [], new Date('2026-12-28T12:00:00')).map(d => d.due)).toEqual(['2026-01-10', '2027-01-10'])
  })
})

describe('year model', () => {
  const cats: Category[] = [
    { id: 'a', name: 'Eating out', emoji: '🍕', budget_cents: 10000 },
    { id: 'b', name: 'Groceries', emoji: '🛒', budget_cents: 40000 },
    { id: 'z', name: 'Old', emoji: '📦', budget_cents: 5000, archived: true },
  ]
  const rows = [
    { month: 1, category_id: 'a', is_bill: false, total_cents: 7000 }, { month: 1, category_id: 'b', is_bill: false, total_cents: 30000 },
    { month: 3, category_id: 'b', is_bill: true, total_cents: 60500 }, { month: 3, category_id: null, is_bill: false, total_cents: 1000 },
  ]
  const m = yearModel(rows, cats)
  it('splits months into everyday and bills', () => {
    expect(m.months[0]).toMatchObject({ everyday: 37000, bills: 0, total: 37000 })
    expect(m.months[2]).toMatchObject({ everyday: 1000, bills: 60500, total: 61500 })
    expect(m.months[5].total).toBe(0)
  })
  it('totals and busiest month', () => {
    expect(m).toMatchObject({ total: 98500, everyday: 38000, bills: 60500 })
    expect(m.topMonth?.month).toBe(3)
  })
  it('categories: everyday only, ranked, with yearly budget, uncategorised last resort, archived hidden if unused', () => {
    expect(m.categories.map(c => c.name)).toEqual(['Groceries', 'Eating out', 'Uncategorised'])
    expect(m.categories[0]).toMatchObject({ spent: 30000, budget: 480000 }) // bill money is not counted here
  })
  it('with bills included, bill money counts in its category', () => {
    const all = yearModel(rows, cats, true)
    expect(all.categories[0]).toMatchObject({ name: 'Groceries', spent: 90500 })
    expect(all.everyday).toBe(38000) // the everyday/bill split of the months does not change
  })
  it('monthly budget ignores archived categories', () => expect(m.monthlyBudget).toBe(50000))
  it('an empty year', () => expect(yearModel([], cats).topMonth).toBeNull())
})

describe('niceAxis', () => {
  it('rounds the top to a clean number with 4 even steps', () => {
    expect(niceAxis(37000)).toEqual({ top: 40000, ticks: [0, 10000, 20000, 30000, 40000] })
    expect(niceAxis(61500).top).toBe(80000) // clean steps (20,000) beat a tighter but ugly 62,500
    expect(niceAxis(100).top).toBeGreaterThanOrEqual(100)
  })
  it('does not waste space: a 1,388 euro peak gets a 1,600 euro axis, not 2,000', () => {
    expect(niceAxis(138800)).toEqual({ top: 160000, ticks: [0, 40000, 80000, 120000, 160000] })
  })
  it('always covers the maximum', () => { for (const v of [1, 99, 1234, 98765, 4_000_000]) expect(niceAxis(v).top).toBeGreaterThanOrEqual(v) })
  it('has a sensible empty case', () => expect(niceAxis(0).ticks[0]).toBe(0))
})

import { changes, isBillPayment } from './expense'
describe('expense edit payload', () => {
  const old: Expense = { id: 'x', member_id: 'm', category_id: 'a', amount_cents: 1250, note: 'lunch', spent_on: '2026-11-03' }
  const same = { cents: 1250, cat: 'a', note: 'lunch', date: '2026-11-03' }
  it('is empty when nothing changed, so nothing is sent', () => expect(changes(old, same)).toEqual({}))
  it('sends only the fields that changed', () => {
    expect(changes(old, { ...same, cents: 2150 })).toEqual({ amount_cents: 2150 })
    expect(changes(old, { ...same, cat: 'b', note: 'dinner' })).toEqual({ category_id: 'b', note: 'dinner' })
    expect(changes(old, { ...same, date: '2026-11-02' })).toEqual({ spent_on: '2026-11-02' })
  })
  it('never sends an empty category (an uncategorised expense stays as it is)', () => {
    expect(changes({ ...old, category_id: null }, { ...same, cat: '' })).toEqual({})
  })
})

import { fitWithin } from './image'
describe('fitWithin (receipt photo size)', () => {
  it('shrinks the longest side to the limit, keeping the shape', () => {
    expect(fitWithin(4000, 3000)).toEqual({ w: 1600, h: 1200 })
    expect(fitWithin(3000, 4000)).toEqual({ w: 1200, h: 1600 })
  })
  it('never enlarges a small photo', () => expect(fitWithin(800, 600)).toEqual({ w: 800, h: 600 }))
  it('survives extreme shapes', () => { expect(fitWithin(20000, 10).h).toBeGreaterThanOrEqual(1); expect(fitWithin(1, 1)).toEqual({ w: 1, h: 1 }) })
})

import { isSeparateBill } from './expense'
import { isMonthlyBill } from './bills'
describe('which bill payments count as everyday spending', () => {
  it('ordinary expenses and monthly fees count; yearly-type bills are kept apart', () => {
    expect(isSeparateBill({ bill_id: null, monthly_fee: false })).toBe(false)
    expect(isSeparateBill({})).toBe(false)
    expect(isSeparateBill({ bill_id: 'b', monthly_fee: true })).toBe(false) // a monthly fee is ordinary spending
    expect(isSeparateBill({ bill_id: 'b', monthly_fee: false })).toBe(true)
    expect(isSeparateBill({ bill_id: 'b' })).toBe(true) // payments from before the flag existed
  })
  it('only monthly bills skip the "put aside" amount', () => {
    expect([1, 2, 4, 12].map(n => isMonthlyBill({ times_per_year: n as 1 | 2 | 4 | 12 }))).toEqual([false, false, false, true])
  })
})

import { joinMessage } from './join'
describe('joinMessage', () => {
  it('is null once the person is in the family', () => {
    for (const ok of ['parent', 'child', 'already_in_this_family']) expect(joinMessage(ok)).toBeNull()
  })
  it('explains every way it can fail, in plain words', () => {
    for (const bad of ['invalid_code', 'too_many_attempts', 'name_required', 'already_member']) {
      const m = joinMessage(bad)
      expect(m).toBeTruthy(); expect(m).not.toContain('_') // never shows a code word to a person
    }
    expect(joinMessage('invalid_code')).toContain('12')
    expect(joinMessage('too_many_attempts')).toContain('hour')
  })
  it('never treats an unknown answer as success', () => {
    for (const odd of [null, undefined, '', 'PARENT', 42, {}]) expect(joinMessage(odd)).toBeTruthy()
  })
})

describe('expense changes leave tags alone', () => {
  const old = { id: 'x', member_id: 'm', category_id: 'a', amount_cents: 100, note: '', spent_on: '2026-01-01', tag_ids: ['t1'] }
  it('tags are saved on their own (expense_tags), so an unchanged form sends nothing', () => expect(changes(old, { cents: 100, cat: 'a', note: '', date: '2026-01-01' })).toEqual({}))
})
import { tagDiff, withTags } from './expenseTags'
describe('tags per expense', () => {
  it('tagDiff: what to add and what to take off', () => {
    expect(tagDiff(['a', 'b'], ['b', 'c'])).toEqual({ add: ['c'], remove: ['a'] }); expect(tagDiff([], [])).toEqual({ add: [], remove: [] }); expect(tagDiff(['a'], ['a'])).toEqual({ add: [], remove: [] })
  })
  it('withTags turns embedded join rows into tag_ids', () => {
    expect(withTags([{ id: 1, expense_tags: [{ tag_id: 'a' }, { tag_id: 'b' }] }, { id: 2, expense_tags: [] }, { id: 3 }])).toEqual([{ id: 1, tag_ids: ['a', 'b'] }, { id: 2, tag_ids: [] }, { id: 3, tag_ids: [] }])
    expect(withTags(null)).toEqual([])
  })
})

import { NO_TAG, bulkMessage, chunk, usedTagIds, visibleExpenses } from './expense'
describe('Home list filter', () => {
  const list = [
    { id: 1, bill_id: null, monthly_fee: false, tag_ids: ['a'] }, { id: 2, bill_id: null, monthly_fee: false, tag_ids: [] },
    { id: 3, bill_id: 'b', monthly_fee: true, tag_ids: [] }, // a monthly fee: everyday spending
    { id: 4, bill_id: 'b', monthly_fee: false, tag_ids: ['a', 'z'] }, // a yearly bill payment
    { id: 5, bill_id: 'b', monthly_fee: false, tag_ids: [] }, // a yearly bill payment without a tag
  ]
  it('no filter: everyday spending, as before', () => expect(visibleExpenses(list, '').map(x => x.id)).toEqual([1, 2, 3]))
  it('a tag: everything with it, bill payments included (matches the tag total)', () => expect(visibleExpenses(list, 'a').map(x => x.id)).toEqual([1, 4]))
  it('"no tag": untagged everyday spending, which is what is left to tag', () => expect(visibleExpenses(list, NO_TAG).map(x => x.id)).toEqual([2, 3]))
  it('a tag nobody uses shows nothing', () => expect(visibleExpenses(list, 'zzz')).toEqual([]))
  it('lists the tags that are in use', () => expect([...usedTagIds(list)].sort()).toEqual(['a', 'z']))
})
describe('chunk', () => {
  it('splits into pieces of at most the size, keeping order', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]); expect(chunk([], 3)).toEqual([]); expect(chunk([1, 2], 5)).toEqual([[1, 2]])
  })
  it('250 ids become 3 requests of at most 100', () => expect(chunk(Array.from({ length: 250 }, (_, i) => i), 100).map(c => c.length)).toEqual([100, 100, 50]))
  it('refuses a size that would loop forever', () => expect(() => chunk([1], 0)).toThrow())
})
describe('bulkMessage', () => {
  it('says what happened', () => {
    expect(bulkMessage(3, 3, 'Holiday')).toBe('Tagged 3 expenses with #Holiday.'); expect(bulkMessage(1, 1, 'Holiday')).toBe('Tagged 1 expense with #Holiday.')
    expect(bulkMessage(2, 2, null)).toBe('Removed the tags from 2 expenses.')
  })
  it('reports expenses that could not be changed', () => {
    const m = bulkMessage(5, 3, 'Kitchen'); expect(m).toContain('Tagged 3 expenses'); expect(m).toContain('2 expenses could not be changed')
    expect(bulkMessage(2, 1, null)).toContain('1 expense could not be changed')
  })
})

import { categoryExpenses, latest, monthKey, monthOffset, newestFirst, parseMonthKey, separateBillsIn, shiftMonth, spendByDay, sumCents } from './category'
describe('month keys', () => {
  it('formats and parses', () => {
    expect(monthKey(new Date(2026, 10, 5))).toBe('2026-11'); expect(monthKey(new Date(2026, 0, 31))).toBe('2026-01')
    expect(parseMonthKey('2026-11')?.getMonth()).toBe(10)
  })
  it('rejects things that are not months', () => {
    for (const bad of ['2026-13', '2026-00', '26-11', '2026-1', 'november', '', null, undefined, '2026-11-01']) expect(parseMonthKey(bad as string)).toBeNull()
  })
  it('counts months back from now, and refuses the future or the far past', () => {
    const now = new Date('2026-11-15T12:00:00')
    expect(monthOffset('2026-11', now)).toBe(0); expect(monthOffset('2026-10', now)).toBe(-1); expect(monthOffset('2025-11', now)).toBe(-12)
    expect(monthOffset('2026-12', now)).toBeNull(); expect(monthOffset('2020-01', now)).toBeNull(); expect(monthOffset('junk', now)).toBeNull()
  })
  it('shifts across year ends', () => { expect(shiftMonth('2026-01', -1)).toBe('2025-12'); expect(shiftMonth('2026-12', 1)).toBe('2027-01'); expect(shiftMonth('2026-05', -4)).toBe('2026-01') })
})
describe('category expenses', () => {
  const e = (id: string, cat: string, spent_on: string, o: Record<string, unknown> = {}) => ({ id, category_id: cat, spent_on, amount_cents: 100, created_at: `${spent_on}T10:00:00Z`, bill_id: null, monthly_fee: false, ...o })
  const all = [e('a', 'T', '2026-11-02'), e('b', 'T', '2026-11-10'), e('c', 'G', '2026-11-11'), e('d', 'T', '2026-11-10', { created_at: '2026-11-10T18:00:00Z' }),
    e('fee', 'T', '2026-11-05', { bill_id: 'x', monthly_fee: true }), e('yr', 'T', '2026-11-06', { bill_id: 'y', amount_cents: 60000 }), e('e', 'T', '2026-11-08'), e('f', 'T', '2026-11-01')]
  it('keeps the category, everyday spending and monthly fees, and drops yearly bills (the rule behind the Home number)', () => {
    const ids = categoryExpenses(all, 'T').map(x => x.id)
    expect(ids).toContain('fee')          // a monthly fee is everyday spending
    expect(ids).not.toContain('yr')       // a yearly bill payment is not
    expect(ids).not.toContain('c')        // another category is not
  })
  it('newest first, and same-day ones by when they were entered', () => {
    expect(categoryExpenses(all, 'T').map(x => x.id)).toEqual(['d', 'b', 'e', 'fee', 'a', 'f'])
  })
  it('the three latest', () => expect(latest(categoryExpenses(all, 'T')).map(x => x.id)).toEqual(['d', 'b', 'e']))
  it('fewer than three is fine, and none is empty', () => { expect(latest([all[2]]).length).toBe(1); expect(latest([])).toEqual([]) })
  it('does not depend on the order it is given', () => expect(latest([...all].reverse().filter(x => x.category_id === 'T' && !x.bill_id)).map(x => x.id)).toEqual(['d', 'b', 'e']))
  it('totals add up and match what Home counts', () => { expect(sumCents(categoryExpenses(all, 'T'))).toBe(600); expect(sumCents(categoryExpenses(all, 'G'))).toBe(100) })
  it('finds the yearly bills kept apart', () => { expect(separateBillsIn(all, 'T').map(x => x.id)).toEqual(['yr']); expect(separateBillsIn(all, 'G')).toEqual([]) })
  it('an unknown category has nothing', () => expect(categoryExpenses(all, 'nope')).toEqual([]))
  it('ordering helper is stable for missing created_at', () => expect(newestFirst({ spent_on: '2026-01-02' }, { spent_on: '2026-01-01' })).toBeLessThan(0))
})

import { FAMILY_NAME_MAX, NAME_MAX, RESET_SENT, inviteText, isRateLimit, nameProblem, passwordProblem, saveNameMessage, usernameMessage } from './profile'
describe('passwordProblem', () => {
  it('accepts a good password', () => expect(passwordProblem('correct horse', 'correct horse')).toBeNull())
  it('wants at least 8 characters', () => { expect(passwordProblem('short', 'short')).toContain('8'); expect(passwordProblem('1234567', '1234567')).not.toBeNull(); expect(passwordProblem('12345678', '12345678')).toBeNull() })
  it('refuses a password of only spaces', () => expect(passwordProblem('        ', '        ')).toContain('spaces'))
  it('wants both boxes to match', () => expect(passwordProblem('longenough1', 'longenough2')).toContain('do not match'))
  it('checks length before matching, so the first problem is the clearest', () => expect(passwordProblem('abc', 'xyz')).toContain('8'))
})
describe('nameProblem', () => {
  it('accepts sensible names, with spaces and accents', () => { expect(nameProblem('Mia')).toBeNull(); expect(nameProblem('  Nguyễn Thị Hà ')).toBeNull() })
  it('refuses empty and blank', () => { expect(nameProblem('')).toContain('type'); expect(nameProblem('   ')).toContain('type') })
  it('has a limit, measured after trimming', () => {
    expect(nameProblem('x'.repeat(NAME_MAX))).toBeNull(); expect(nameProblem('x'.repeat(NAME_MAX + 1))).toContain(String(NAME_MAX))
    expect(nameProblem(' ' + 'x'.repeat(NAME_MAX) + ' ')).toBeNull()
    expect(nameProblem('y'.repeat(FAMILY_NAME_MAX + 1), FAMILY_NAME_MAX, 'family name')).toContain('family name')
  })
})
describe('usernameMessage and saveNameMessage', () => {
  it('turns answers into plain words and never shows a code word', () => {
    expect(usernameMessage('ok')).toBeNull()
    for (const a of ['invalid', 'taken', 'weird', null, undefined]) { const m = usernameMessage(a); expect(m).toBeTruthy(); expect(m).not.toMatch(/^(invalid|taken)$/) }
    expect(saveNameMessage('ok')).toBeNull(); expect(saveNameMessage('invalid', 'family name')).toContain('family name'); expect(saveNameMessage(undefined)).toBeTruthy()
  })
})
describe('isRateLimit', () => {
  it('recognises a too-many-requests answer however it is worded', () => {
    expect(isRateLimit({ status: 429 })).toBe(true)
    expect(isRateLimit({ message: 'For security purposes, you can only request this after 59 seconds.' })).toBe(true)
    expect(isRateLimit({ message: 'Email rate limit exceeded' })).toBe(true)
  })
  it('does not mistake other errors for it', () => { expect(isRateLimit({ status: 500, message: 'boom' })).toBe(false); expect(isRateLimit(null)).toBe(false); expect(isRateLimit(undefined)).toBe(false) })
})
describe('reset wording and invitations', () => {
  it('the reset message never says whether the account exists', () => { expect(RESET_SENT).toMatch(/^If an account exists/); expect(RESET_SENT).not.toMatch(/not found|no account|unknown/i) })
  it('an invitation has the link, the steps and the right kind of code', () => {
    const t = inviteText({ familyName: 'The Smiths', who: 'kid', code: 'abc123def456', url: 'https://app.example' })
    expect(t).toContain('The Smiths'); expect(t).toContain('https://app.example'); expect(t).toContain('kid code: abc123def456'); expect(t).toContain('Join your family')
    expect(inviteText({ familyName: 'F', who: 'parent', code: 'c', url: 'u' })).toContain('parent code: c')
  })
})

import { badgeText, unseenAnswers } from './badges'
import { DEFAULT_BUDGETS, budgetsChanged, checklistSteps, progress, type Facts } from './checklist'
import { getLocal, removeLocal, setLocal } from './local'

describe('badgeText', () => {
  it('is empty for nothing, the number to 9, then 9+', () => {
    expect(badgeText(0)).toBe(''); expect(badgeText(-3)).toBe(''); expect(badgeText(1)).toBe('1'); expect(badgeText(9)).toBe('9'); expect(badgeText(10)).toBe('9+'); expect(badgeText(250)).toBe('9+')
  })
})
describe('unseenAnswers (what a child has not seen yet)', () => {
  const now = new Date('2026-11-24T12:00:00Z')
  const row = (status: string, daysAgo: number | null) => ({ status, decided_at: daysAgo === null ? null : new Date(now.getTime() - daysAgo * 86_400_000).toISOString() })
  it('counts yes and no answers, not requests still waiting', () => {
    expect(unseenAnswers([row('approved', 1), row('declined', 2), row('pending', 0), row('cancelled', 1)], null, now)).toBe(2)
  })
  it('only answers newer than the last visit', () => {
    const seen = new Date(now.getTime() - 36 * 3_600_000).toISOString() // 1.5 days ago
    expect(unseenAnswers([row('approved', 1), row('approved', 2), row('declined', 3)], seen, now)).toBe(1)
  })
  it('never reaches back more than two weeks, even with no recorded visit (a new device)', () => {
    expect(unseenAnswers([row('approved', 13), row('approved', 15), row('declined', 40)], null, now)).toBe(1)
  })
  it('an answer with no time cannot be counted, and a garbled visit time is ignored', () => {
    expect(unseenAnswers([row('approved', null)], null, now)).toBe(0)
    expect(unseenAnswers([row('approved', 1)], 'not a date', now)).toBe(1)
  })
  it('nothing in, nothing out', () => expect(unseenAnswers([], null, now)).toBe(0))
})

describe('getting-started checklist', () => {
  const base: Facts = { role: 'parent', expenses: 0, members: 1, children: 0, allowances: 0, bills: 0, budgetsChanged: false, budgetsConfirmed: false, standalone: false, jarsVisited: false }
  const ids = (f: Partial<Facts>) => checklistSteps({ ...base, ...f }).map(s => s.id)
  const done = (f: Partial<Facts>) => Object.fromEntries(checklistSteps({ ...base, ...f }).map(s => [s.id, s.done]))
  it('a brand-new family starts at nothing done', () => {
    expect(progress(checklistSteps(base))).toEqual({ done: 0, total: 3, complete: false })
    expect(ids({})).toEqual(['expense', 'budgets', 'invite', 'bill', 'install'])
  })
  it('the allowance step only exists once there is a child', () => {
    expect(ids({ children: 0 })).not.toContain('allowance'); expect(ids({ members: 2, children: 1 })).toContain('allowance')
  })
  it('each step turns done from the family\'s own data', () => {
    expect(done({ expenses: 1 }).expense).toBe(true); expect(done({ members: 2 }).invite).toBe(true); expect(done({ children: 1, allowances: 1 }).allowance).toBe(true)
    expect(done({ bills: 1 }).bill).toBe(true); expect(done({ standalone: true }).install).toBe(true)
  })
  it('budgets count as done if edited OR confirmed by a parent', () => {
    expect(done({}).budgets).toBe(false); expect(done({ budgetsChanged: true }).budgets).toBe(true); expect(done({ budgetsConfirmed: true }).budgets).toBe(true)
  })
  it('optional steps never hold the checklist open', () => {
    const f = { expenses: 3, members: 2, budgetsConfirmed: true }
    expect(progress(checklistSteps({ ...base, ...f }))).toEqual({ done: 3, total: 3, complete: true })
    expect(done(f).bill).toBe(false) // still not done, and not needed
  })
  it('with a child, finishing needs the allowance too', () => {
    const f = { expenses: 3, members: 2, budgetsConfirmed: true, children: 1 }
    expect(progress(checklistSteps({ ...base, ...f })).complete).toBe(false)
    expect(progress(checklistSteps({ ...base, ...f, allowances: 1 })).complete).toBe(true)
  })
  it('a child gets a short list of their own', () => {
    const kid = (f: Partial<Facts>) => checklistSteps({ ...base, role: 'child', ...f })
    expect(kid({}).map(s => s.id)).toEqual(['expense', 'jars', 'install'])
    expect(progress(kid({}))).toEqual({ done: 0, total: 2, complete: false })
    expect(progress(kid({ expenses: 1, jarsVisited: true })).complete).toBe(true)
  })
  it('every step says where to go or what to do', () => { for (const s of checklistSteps({ ...base, children: 1 })) expect(Boolean(s.to || s.action)).toBe(true) })
  it('knows when the starting budgets were changed', () => {
    const start = Object.entries(DEFAULT_BUDGETS).map(([name, budget_cents]) => ({ name, budget_cents }))
    expect(budgetsChanged(start)).toBe(false)
    expect(budgetsChanged(start.map(c => (c.name === 'Fun' ? { ...c, budget_cents: 9000 } : c)))).toBe(true)
    expect(budgetsChanged([...start, { name: 'Pets', budget_cents: 0 }])).toBe(true)
    expect(budgetsChanged(start.slice(1))).toBe(true)
    expect(budgetsChanged(start.map(c => (c.name === 'Kids' ? { ...c, archived: true } : c)))).toBe(true)
    expect(budgetsChanged(start.map(c => (c.name === 'Kids' ? { ...c, name: 'Children' } : c)))).toBe(true)
  })
})

describe('local storage helper', () => {
  it('stores and removes', () => {
    const mem: Record<string, string> = {}
    ;(globalThis as unknown as { window: unknown }).window = { localStorage: { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v }, removeItem: (k: string) => { delete mem[k] } } }
    setLocal('a', '1'); expect(getLocal('a')).toBe('1'); removeLocal('a'); expect(getLocal('a')).toBeNull()
  })
  it('never throws when the browser refuses storage', () => {
    const boom = () => { throw new Error('blocked') }
    ;(globalThis as unknown as { window: unknown }).window = { localStorage: { getItem: boom, setItem: boom, removeItem: boom } }
    expect(getLocal('a')).toBeNull(); expect(() => setLocal('a', '1')).not.toThrow(); expect(() => removeLocal('a')).not.toThrow()
  })
})

import { SOON_DAYS, UPCOMING_DAYS, comingUp, dueBillCount, dueText, nextUnpaid, urgency } from './bills'
describe('urgency and wording of a due date', () => {
  it('overdue below zero, soon up to 7 days, upcoming up to 30, then later (boundaries exact)', () => {
    const at = (d: number) => urgency(d)
    expect([at(-30), at(-1)]).toEqual(['overdue', 'overdue']); expect([at(0), at(1), at(SOON_DAYS)]).toEqual(['soon', 'soon', 'soon'])
    expect([at(SOON_DAYS + 1), at(UPCOMING_DAYS)]).toEqual(['upcoming', 'upcoming']); expect([at(UPCOMING_DAYS + 1), at(400)]).toEqual(['later', 'later'])
  })
  it('says it in plain words, singular and plural', () => {
    expect(dueText(0)).toBe('Due today'); expect(dueText(1)).toBe('Due tomorrow'); expect(dueText(3)).toBe('Due in 3 days'); expect(dueText(-1)).toBe('1 day overdue'); expect(dueText(-5)).toBe('5 days overdue')
  })
})
describe('coming up', () => {
  const today = new Date('2026-11-24T12:00:00')
  const bill = (id: string, due_month: number, due_day: number, o: Partial<Bill> = {}): Bill => ({ id, name: id, category_id: null, amount_cents: 1000, times_per_year: 1, due_month, due_day, archived: false, created_at: '2026-11-01T00:00:00Z', ...o })
  const all = [bill('Overdue', 11, 20), bill('Soon', 11, 27), bill('Upcoming', 12, 15), bill('Later', 3, 1), bill('Ended', 11, 25, { archived: true })]
  it('lists overdue, soon and upcoming bills, soonest first, and leaves out later and ended ones', () => {
    expect(comingUp(all, [], today).map(c => [c.bill.id, urgency(c.next.days)])).toEqual([['Overdue', 'overdue'], ['Soon', 'soon'], ['Upcoming', 'upcoming']])
  })
  it('a paid date drops out', () => {
    const paid: Payment = { id: 'p', bill_id: 'Soon', due_on: '2026-11-27', expense_id: 'e', expenses: { amount_cents: 1000, spent_on: '2026-11-26' } }
    expect(comingUp(all, [paid], today).map(c => c.bill.id)).toEqual(['Overdue', 'Upcoming'])
  })
  it('a bill unpaid for months shows once, with a count of the rest', () => {
    const monthly = bill('Monthly', 1, 5, { times_per_year: 12, created_at: '2025-01-01T00:00:00Z' })
    const rows = comingUp([monthly], [], today)
    expect(rows).toHaveLength(1); expect(rows[0].next.due).toBe('2026-01-05'); expect(rows[0].more).toBe(11) // Jan to Nov overdue, plus 5 Dec inside 30 days = 12 dates
  })
  it('the window can be changed', () => {
    expect(comingUp(all, [], today, 2).map(c => c.bill.id)).toEqual(['Overdue'])
    expect(comingUp(all, [], today, 5).map(c => c.bill.id)).toEqual(['Overdue', 'Soon'])
  })
  it('looks across the new year', () => {
    expect(comingUp([bill('NewYear', 1, 3)], [], new Date('2026-12-28T12:00:00')).map(c => c.next.due)).toEqual(['2027-01-03'])
  })
  it('nothing in, nothing out', () => { expect(comingUp([], [], today)).toEqual([]); expect(comingUp([bill('Later', 3, 1)], [], today)).toEqual([]) })
  it('finds each bill\'s next unpaid date, including far-off ones', () => {
    const n = nextUnpaid(all, [], today)
    expect(n.get('Overdue')?.due).toBe('2026-11-20'); expect(n.get('Later')?.due).toBe('2027-03-01'); expect(n.has('Ended')).toBe(false)
  })
  it('counts bills, not dates', () => {
    const dues = comingUp([bill('Monthly', 1, 5, { times_per_year: 12, created_at: '2025-01-01T00:00:00Z' }), ...all.slice(0, 2)], [], today)
    expect(dueBillCount(dues)).toBe(3)
    expect(dueBillCount([{ bill: all[0] }, { bill: all[0] }, { bill: all[1] }])).toBe(2)
  })
})

describe('breakdown (where the money goes)', () => {
  const cat = (id: string, name: string): Category => ({ id, name, emoji: '•', budget_cents: 0, archived: false })
  const names = ['A', 'B', 'C', 'D', 'E', 'F', 'G']
  const cats = names.map(n => cat(n.toLowerCase(), n))
  const x = (category_id: string | null, amount_cents: number, o: Record<string, unknown> = {}) => ({ category_id, amount_cents, tag_ids: [] as string[], bill_id: null, monthly_fee: false, spent_on: '2026-11-05', ...o })

  it('shares as tenths always add up to exactly 100.0', () => {
    expect(tenths([1, 1, 1]).reduce((a, b) => a + b, 0)).toBe(1000)
    expect(tenths([1, 1, 1])).toEqual([334, 333, 333]) // the leftover tenth goes to the first of equal remainders
    expect(tenths([720, 480, 410, 360, 290, 580]).reduce((a, b) => a + b, 0)).toBe(1000)
    expect(tenths([0, 0])).toEqual([0, 0]); expect(tenths([])).toEqual([])
    expect(tenths([5])).toEqual([1000])
  })

  it('splits spending by category, biggest first, with shares that add up to 100', () => {
    const b = breakdown([x('a', 72000), x('b', 48000), x('c', 41000), x('d', 36000), x('e', 29000), x('f', 27000), x('g', 19000), x(null, 12000)], null, cats, [])
    expect(b.total).toBe(284000)
    expect(b.slices.map(s => s.name)).toEqual(['A', 'B', 'C', 'D', 'E', '3 more categories']) // 8 sources: top 5, then a group of the other 3
    expect(b.slices[0]).toMatchObject({ cents: 72000, pct: 25.4, group: false, categoryId: 'a' })
    expect(b.slices[5]).toMatchObject({ cents: 58000, group: true, categoryId: null, keys: ['f', 'g', 'none'] })
    expect(b.slices[5].details.map(d => d.name)).toEqual(['F', 'G', 'Uncategorised'])
    expect(Math.round(b.slices.reduce((s, v) => s + v.pct, 0) * 10)).toBe(1000)
  })

  it('does not hide a single category inside a group', () => {
    const six = breakdown(names.slice(0, 6).map((n, i) => x(n.toLowerCase(), (6 - i) * 1000)), null, cats, [])
    expect(six.slices).toHaveLength(6); expect(six.slices.every(s => !s.group)).toBe(true)
    expect(new Set(six.slices.map(s => s.color)).size).toBe(6) // the sixth gets the grey, not a repeated colour
    const seven = breakdown(names.map((n, i) => x(n.toLowerCase(), (7 - i) * 1000)), null, cats, [])
    expect(seven.slices).toHaveLength(6); expect(seven.slices[5].name).toBe('2 more categories')
  })

  it('counts monthly fees but keeps yearly bill payments apart', () => {
    const b = breakdown([x('a', 1000), x('a', 500, { bill_id: 'b1', monthly_fee: true }), x('a', 60000, { bill_id: 'b2' })], null, cats, [])
    expect(b.total).toBe(1500); expect(b.separateBills).toBe(60000)
    expect(b.slices).toHaveLength(1); expect(b.slices[0].pct).toBe(100)
  })

  it('compares each slice, and the group, with the other period', () => {
    const cur = [x('a', 5000), x('b', 3000), x('c', 100), x('d', 100), x('e', 100), x('f', 100), x('g', 100)]
    const prev = [x('a', 2000), x('b', 4000), x('f', 50), x('g', 300)]
    const b = breakdown(cur, prev, cats, [])
    expect(b.prevTotal).toBe(6350); expect(b.delta).toBe(8500 - 6350)
    expect(b.slices[0]).toMatchObject({ name: 'A', prev: 2000, delta: 3000 }); expect(b.slices[1].delta).toBe(-1000)
    const more = b.slices[b.slices.length - 1]
    expect(more.group).toBe(true); expect(more.delta).toBe(more.cents - more.prev!)
    expect(breakdown(cur, null, cats, []).slices.every(s => s.delta === null && s.prev === null)).toBe(true)
  })

  it('lists the tags inside a category, with "No tag" last and shares of that category', () => {
    const tags = [{ id: 't1', name: 'Weekly shop' }, { id: 't2', name: 'Party' }]
    const b = breakdown([x('a', 54000, { tag_ids: ['t1'] }), x('a', 10000, { tag_ids: ['t2'] }), x('a', 8000)], null, cats, tags)
    expect(b.slices[0].details.map(d => d.name)).toEqual(['Weekly shop', 'Party', 'No tag'])
    expect(b.slices[0].details.map(d => d.pct)).toEqual([75, 13.9, 11.1])
    expect(b.slices[0].details.every(d => d.width === Math.round(d.pct))).toBe(true)
    const noTagFirstBig = breakdown([x('a', 90000), x('a', 1000, { tag_ids: ['t2'] })], null, cats, tags)
    expect(noTagFirstBig.slices[0].details.map(d => d.name)).toEqual(['Party', 'No tag']) // even when it is the biggest
  })

  it('handles an empty month and categories with nothing spent', () => {
    const b = breakdown([], [x('a', 100)], cats, [])
    expect(b.total).toBe(0); expect(b.slices).toEqual([]); expect(b.prevTotal).toBe(100)
  })

  it('can count yearly bills and annual fees in the categories', () => {
    const rows = [{ month: 1, category_id: 'a', is_bill: false, total_cents: 1000 }, { month: 2, category_id: 'a', is_bill: true, total_cents: 5000 }, { month: 2, category_id: 'b', is_bill: true, total_cents: 2000 }]
    const y = yearBreakdown(rows, cats, true)
    expect(y.total).toBe(8000); expect(y.separateBills).toBe(0)
    expect(y.slices.map(s => [s.name, s.cents])).toEqual([['A', 6000], ['B', 2000]])
    expect(y.mix[1].cents).toEqual([5000, 2000])
    expect(yearBreakdown(rows, cats).total).toBe(1000)
  })

  it('reads a year from the database rows: no bills, a mix per month, and a group when there are many categories', () => {
    const rows = [
      { month: 1, category_id: 'a', is_bill: false, total_cents: 3000 }, { month: 1, category_id: 'b', is_bill: false, total_cents: 1000 },
      { month: 2, category_id: 'a', is_bill: false, total_cents: 1000 }, { month: 2, category_id: 'b', is_bill: false, total_cents: 3000 },
      { month: 2, category_id: 'a', is_bill: true, total_cents: 99999 },
    ]
    const y = yearBreakdown(rows, cats)
    expect(y.total).toBe(8000); expect(y.separateBills).toBe(99999)
    expect(y.slices.map(s => [s.name, s.cents, s.pct])).toEqual([['A', 4000, 50], ['B', 4000, 50]])
    expect(y.mix).toHaveLength(12); expect(y.mix[0]).toEqual({ month: 1, cents: [3000, 1000] }); expect(y.mix[1].cents).toEqual([1000, 3000]); expect(y.mix[5].cents).toEqual([0, 0])
    const many = yearBreakdown(names.map((n, i) => ({ month: 3, category_id: n.toLowerCase(), is_bill: false, total_cents: 1000 * (7 - i) })), cats)
    expect(many.slices).toHaveLength(6); expect(many.mix[2].cents.reduce((a, b) => a + b, 0)).toBe(28000)
  })
})

describe('comparison periods for the breakdown', () => {
  it('compares the month being lived in with the same days of last month', () => {
    const w = monthWindows('2026-11', new Date(2026, 10, 26))
    expect(w).toMatchObject({ current: true, lastDay: 26, start: '2026-11-01', end: '2026-12-01', prevStart: '2026-10-01', prevEnd: '2026-10-27' })
  })
  it('compares a finished month with the whole month before', () => {
    const w = monthWindows('2026-09', new Date(2026, 10, 26))
    expect(w).toMatchObject({ current: false, lastDay: 30, start: '2026-09-01', end: '2026-10-01', prevStart: '2026-08-01', prevEnd: '2026-09-01' })
  })
  it('does not run past the end of a shorter month before', () => {
    expect(monthWindows('2026-03', new Date(2026, 2, 31)).prevEnd).toBe('2026-03-01') // February has 28 days: all of it
    expect(monthWindows('2026-01', new Date(2026, 0, 15))).toMatchObject({ prevStart: '2025-12-01', prevEnd: '2025-12-16' })
  })
  it('splits rows into the two periods', () => {
    const rows = [{ spent_on: '2026-10-05' }, { spent_on: '2026-10-26' }, { spent_on: '2026-10-27' }, { spent_on: '2026-11-03' }, { spent_on: '2026-11-26' }, { spent_on: '2026-09-30' }]
    const { cur, prev } = splitForComparison(rows, '2026-11', new Date(2026, 10, 26))
    expect(cur.map(r => r.spent_on)).toEqual(['2026-11-03', '2026-11-26'])
    expect(prev.map(r => r.spent_on)).toEqual(['2026-10-05', '2026-10-26'])
  })
})

describe('flow diagram layout', () => {
  const items = [{ id: 'a', name: 'A', color: '#000', cents: 7000, pct: 70 }, { id: 'b', name: 'B', color: '#111', cents: 3000, pct: 30 }, { id: 'z', name: 'Z', color: '#222', cents: 0, pct: 0 }]
  const f = flowLayout(items, { bodyHeight: 100, gap: 10, pad: 5 })
  it('draws block heights to scale and skips empty ones', () => {
    expect(f.nodes.map(n => n.id)).toEqual(['a', 'b']); expect(f.nodes[0].h).toBe(70); expect(f.nodes[1].h).toBe(30)
    expect(f.left.h).toBe(100); expect(f.ribbons).toHaveLength(2)
  })
  it('leaves a gap between blocks and fits them in the picture', () => {
    expect(f.nodes[1].y - (f.nodes[0].y + f.nodes[0].h)).toBe(10)
    const last = f.nodes[1]; expect(last.y + last.h + 5).toBeLessThanOrEqual(f.height)
    expect(f.height).toBe(100 + 10 + 10)
  })
  it('does not break with nothing to draw', () => { const e = flowLayout([]); expect(e.nodes).toEqual([]); expect(e.ribbons).toEqual([]) })
})

describe('euroTidy', () => {
  it('drops zero cents and keeps real ones', () => {
    expect(euroTidy(72000)).toBe('€720'); expect(euroTidy(8000)).toBe('€80'); expect(euroTidy(450)).toBe('€4.50'); expect(euroTidy(0)).toBe('€0')
    expect(euroTidy(12345)).toBe('€123') // from 100 euro up, cents are noise
    expect(euroTidy(-3500)).toBe('-€35')
  })
})

describe('annual fee flag', () => {
  const old = { id: 'e', member_id: 'p', category_id: 'c', amount_cents: 9900, note: 'club', spent_on: '2026-09-03' } as Expense
  it('is kept apart from everyday spending, like a yearly bill', () => {
    expect(isSeparateBill({ bill_id: null, monthly_fee: false, annual_fee: true })).toBe(true)
    expect(isSeparateBill({ bill_id: null, monthly_fee: false, annual_fee: false })).toBe(false)
    expect(isSeparateBill({ bill_id: null })).toBe(false) // rows from before the flag existed have no value
    expect(isSeparateBill({ bill_id: 'b', monthly_fee: true, annual_fee: false })).toBe(false) // a monthly fee still counts
    expect(isBillPayment({ bill_id: null, monthly_fee: false })).toBe(false) // an annual fee is not a bill payment (it can be edited)
    expect(isBillPayment({ bill_id: 'b', monthly_fee: false })).toBe(true)
  })
  it('stays visible in the lists so it can be found and corrected', () => {
    const all = [{ id: 1, bill_id: null, monthly_fee: false, annual_fee: true }, { id: 2, bill_id: null, monthly_fee: false }, { id: 3, bill_id: 'b', monthly_fee: false }]
    expect(visibleExpenses(all, '').map(x => x.id)).toEqual([1, 2]) // the yearly bill payment is on the Plan page
    expect(visibleExpenses(all, NO_TAG).map(x => x.id)).toEqual([1, 2])
  })
  it('is left out of category numbers and listed with the kept-apart ones', () => {
    const rows = [{ category_id: 'c', bill_id: null, monthly_fee: false, annual_fee: true, spent_on: '2026-09-03' }, { category_id: 'c', bill_id: null, monthly_fee: false, annual_fee: false, spent_on: '2026-09-04' }]
    expect(categoryExpenses(rows, 'c')).toHaveLength(1); expect(separateBillsIn(rows, 'c')).toHaveLength(1)
  })
  it('is left out of the breakdown shares and reported apart', () => {
    const x = (cat: string, cents: number, o: Record<string, unknown> = {}) => ({ category_id: cat, amount_cents: cents, tag_ids: [] as string[], bill_id: null, monthly_fee: false, annual_fee: false, spent_on: '2026-09-03', ...o })
    const b = breakdown([x('a', 1000), x('a', 9900, { annual_fee: true })], null, [{ id: 'a', name: 'A', emoji: '•', budget_cents: 0 }], [])
    expect(b.total).toBe(1000); expect(b.separateBills).toBe(9900)
  })
  it('is only sent when it changed', () => {
    expect(changes(old, { cents: 9900, cat: 'c', note: 'club', date: '2026-09-03', annual: false })).toEqual({}) // unchanged: nothing to save
    expect(changes(old, { cents: 9900, cat: 'c', note: 'club', date: '2026-09-03', annual: true })).toEqual({ annual_fee: true })
    expect(changes({ ...old, annual_fee: true }, { cents: 9900, cat: 'c', note: 'club', date: '2026-09-03', annual: false })).toEqual({ annual_fee: false })
    expect(changes(old, { cents: 100, cat: 'c', note: 'club', date: '2026-09-03' })).toEqual({ amount_cents: 100 }) // callers that do not know about it send nothing
  })
  it('spots bank descriptions that say a payment covers a year', () => {
    for (const d of ['ANWB annual fee 2026', 'Yearly membership Sportclub', 'insurance 480 per year', 'Jaarlijkse bijdrage', 'JAARPREMIE autoverzekering', 'Pay a year ahead']) expect(looksAnnual(d), d).toBe(true)
    for (const d of ['Albert Heijn Amsterdam', 'Annualist Books', 'Monthly fee Spotify', 'Payment for yearbook photos', '']) expect(looksAnnual(d), d).toBe(false)
  })
})

describe('classify (suggestions with a reason and a confidence)', () => {
  const C = (id: string, name: string): Category => ({ id, name, emoji: '•', budget_cents: 0, archived: false })
  const cats = [C('g', 'Groceries'), C('e', 'Eating out'), C('t', 'Transport'), C('h', 'Health'), C('f', 'Fun'), C('o', 'Other')]
  const hist = (rows: [string, string][]) => buildHistory(rows.map(([note, category_id]) => ({ note, category_id })))

  it('is confident after three consistent examples and says how many', () => {
    const h = hist([['Bakkerij Kramer', 'e'], ['Bakkerij Kramer Utrecht', 'e'], ['Bakkerij Kramer 12', 'e']])
    const s = classify('Bakkerij Kramer', h, cats)!
    expect(s).toMatchObject({ categoryId: 'e', source: 'history', confidence: 'high' })
    expect(s.why).toBe('3 earlier expenses mentioning "bakkerij" went to Eating out.')
  })
  it('only offers (medium) on two examples, so it is not pre-selected', () => {
    const s = classify('Bakkerij Kramer', hist([['Bakkerij Kramer', 'e'], ['Bakkerij Kramer Utrecht', 'e']]), cats)!
    expect(s.confidence).toBe('medium'); expect(s.why).toContain('2 earlier expenses')
  })
  it('does not suggest when the history contradicts itself', () => {
    const h = hist([['Zeta Corner', 'e'], ['Zeta Corner', 'g'], ['Zeta Corner', 'e'], ['Zeta Corner', 'g']])
    expect(classify('Zeta Corner', h, cats)).toBeNull()
  })
  it('starter rules are confident and name the rule', () => {
    expect(classify('Lidl Berlin 1234', new Map(), cats)).toMatchObject({ categoryId: 'g', source: 'keyword', confidence: 'high', matched: 'lidl', why: 'Starter rule: "lidl" is usually Groceries.' })
  })
  it('knows common shops across Europe', () => {
    const cases: [string, string][] = [['Albert Heijn 1042', 'g'], ['EDEKA Muenchen', 'g'], ['Carrefour Market Lyon', 'g'], ['MERCADONA 123 Madrid', 'g'], ['Tesco Stores 3421', 'g'], ['Boulangerie Paul', 'e'],
      ['Lieferando bestellung', 'e'], ['SNCF Voyages', 't'], ['Deutsche Bahn AG', 't'], ['Apotheke am Markt', 'h'], ['Kinepolis Brussel', 'f'], ['Netflix.com', 'f']]
    for (const [d, id] of cases) expect(classify(d, new Map(), cats)?.categoryId, d).toBe(id)
  })
  it('understands other names for the same kind of spending', () => {
    const renamed = [C('x', 'Food'), C('y', 'Leisure'), C('z', 'Travel')]
    expect(classify('Jumbo 22', new Map(), renamed)?.categoryId).toBe('x')
    expect(classify('Spotify AB', new Map(), renamed)?.categoryId).toBe('y')
    expect(classify('Flixbus', new Map(), renamed)?.categoryId).toBe('z')
    expect(classify('Jumbo 22', new Map(), [C('q', 'Snacks')])).toBeNull() // a name it cannot place: ask, never guess
  })
  it('the starter lists and the accepted names cover the same kinds', () => {
    expect(Object.keys(STARTER_RULES).sort()).toEqual(Object.keys(CATEGORY_NAMES).sort())
    for (const words of Object.values(STARTER_RULES)) for (const w of words) expect(w, w).toBe(w.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()) // typed without accents, as descriptions are compared
  })
  it('keeps short words from matching inside longer ones', () => {
    for (const d of ['Cooperative society', 'Boltzmann Institute', 'Total Commander licence', 'Sparkling water bar']) expect(classify(d, new Map(), cats), d).toBeNull()
  })
  it('ignores archived categories', () => {
    expect(classify('Lidl', new Map(), [{ ...C('g', 'Groceries'), archived: true }])).toBeNull()
  })
})

describe('family rules', () => {
  const C = (id: string, name: string): Category => ({ id, name, emoji: '•', budget_cents: 0, archived: false })
  const cats = [C('g', 'Groceries'), C('e', 'Eating out'), C('t', 'Transport'), C('f', 'Fun'), C('o', 'Other')]
  const R = (pattern: string, category_id: string, o: Partial<Rule> = {}): Rule => ({ id: pattern + category_id, pattern, min_cents: null, max_cents: null, category_id, tag_id: null, annual_fee: false, status: 'on', ...o })
  const none = new Map()

  it('match the description ignoring case and accents, with the same word rules as the starter list', () => {
    expect(ruleMatches(R('cafe de jaren', 'e'), 'CAFÉ de Jaren Amsterdam')).toBe(true)
    expect(ruleMatches(R('sportclub', 'f'), 'SEPA Sportclub Rijnstad 123')).toBe(true)
    expect(ruleMatches(R('ah', 'g'), 'Bahrain Air')).toBe(false) // a short pattern only matches a whole word
    expect(ruleMatches(R('ah', 'g'), 'AH Utrecht')).toBe(true)
    expect(ruleMatches(R('shops', 'g'), 'Webshops')).toBe(true) // 5 letters or more match inside a word
    expect(ruleMatches(R('shop', 'g'), 'Webshop')).toBe(false) // up to 4 letters: whole words only
  })
  it('amount ranges: inclusive, and waiting until an amount is known', () => {
    const r = R('shell', 't', { min_cents: 6000 }), both = R('shell', 't', { min_cents: 1000, max_cents: 2000 })
    expect(ruleMatches(r, 'Shell Utrecht', 6000)).toBe(true); expect(ruleMatches(r, 'Shell Utrecht', 5999)).toBe(false)
    expect(ruleMatches(r, 'Shell Utrecht')).toBe(false)
    expect(ruleMatches(both, 'Shell', 1000)).toBe(true); expect(ruleMatches(both, 'Shell', 2000)).toBe(true); expect(ruleMatches(both, 'Shell', 2001)).toBe(false)
    expect(ruleMatches(R('shell', 't', { max_cents: 500 }), 'Shell', 500)).toBe(true)
  })
  it('are followed first, ahead of history and the starter list', () => {
    const s = classify('Lidl Berlin', none, cats, { rules: [R('lidl', 'e')] })!
    expect(s).toMatchObject({ categoryId: 'e', source: 'rule', confidence: 'high' }); expect(s.why).toBe('Your rule: "lidl" goes to Eating out.')
    const h = buildHistory([{ note: 'Lidl Berlin', category_id: 'f' }, { note: 'Lidl Berlin', category_id: 'f' }, { note: 'Lidl Berlin', category_id: 'f' }])
    expect(classify('Lidl Berlin', h, cats, { rules: [R('lidl', 'e')] })?.categoryId).toBe('e')
  })
  it('the most specific rule wins: an amount range, then the longer text', () => {
    const rules = [R('shell', 't'), R('shell express', 'e'), R('shell', 'g', { min_cents: 6000 })]
    expect(classify('Shell Express 20', none, cats, { rules, cents: 2000 })?.categoryId).toBe('e') // longer text beats shorter
    expect(classify('Shell Express 80', none, cats, { rules, cents: 8000 })?.categoryId).toBe('g') // a range beats a longer text
    expect(classify('Shell Utrecht', none, cats, { rules, cents: 2000 })?.categoryId).toBe('t')
  })
  it('can also set a tag and the annual-fee flag', () => {
    const s = classify('Sportclub contributie', none, cats, { rules: [R('sportclub', 'f', { tag_id: 'tag1', annual_fee: true })] })!
    expect(s.tagId).toBe('tag1'); expect(s.annualFee).toBe(true); expect(s.why).toContain('as an annual fee')
    expect(classify('Lidl', none, cats)?.annualFee).toBeUndefined() // starter rules never do
  })
  it('are ignored when off, dismissed, or pointing at an archived or unknown category', () => {
    for (const status of ['off', 'dismissed'] as const) expect(classify('Zzz Corner', none, cats, { rules: [R('zzz corner', 'f', { status })] })).toBeNull()
    expect(classify('Zzz Corner', none, cats, { rules: [R('zzz corner', 'x')] })).toBeNull()
    expect(classify('Zzz Corner', none, [{ ...C('f', 'Fun'), archived: true }], { rules: [R('zzz corner', 'f')] })).toBeNull()
  })

  it('turn a note into a pattern that matches its own note', () => {
    expect(patternFromNote('Bakkerij Kramer Utrecht')).toBe('bakkerij kramer')
    expect(patternFromNote('BEA NR:XY12 Albert Heijn 1234')).toBe('albert heijn')
    expect(patternFromNote('Bakkerij 12 Kramer')).toBe('bakkerij') // not adjacent: one word, so the rule still matches its own note
    expect(patternFromNote('Zoe')).toBeNull(); expect(patternFromNote('1234 56')).toBeNull()
    for (const n of ['Bakkerij Kramer Utrecht', 'Bakkerij 12 Kramer', 'Café de Jaren']) expect(ruleMatches(R(patternFromNote(n)!, 'e'), n), n).toBe(true)
  })
  it('normalises what a person types', () => { expect(normalizeText('  CAFÉ   De  Jaren ')).toBe('cafe de jaren') })

  it('learned patterns: seen 3 times and nearly always in one category, not already a rule, not already known to the starter list', () => {
    const rows = [...Array(4).fill('Kramer Corner Utrecht'), 'Kramer Corner', ...Array(3).fill('Lidl Berlin'), ...Array(2).fill('Rare Place'), 'Mixed Shop', 'Mixed Shop', 'Mixed Shop'].map((note, i) => ({ note, category_id: note === 'Mixed Shop' ? (i % 2 ? 'g' : 'e') : note.startsWith('Kramer') ? 'e' : note.startsWith('Lidl') ? 'g' : 'f' }))
    const l = learnedSuggestions(rows, cats, [])
    expect(l.map(x => [x.pattern, x.categoryId, x.count])).toEqual([['kramer corner', 'e', 5]]) // Lidl is a starter shop, Rare Place has 2, Mixed Shop is inconsistent
    expect(learnedSuggestions(rows, cats, [R('kramer corner', 'e', { status: 'dismissed' })])).toEqual([]) // turned down: not offered again
    expect(learnedSuggestions(rows, cats, [R('kramer corner', 'e')])).toEqual([]) // already a rule
    expect(learnedSuggestions(rows, [{ ...C('e', 'Eating out'), archived: true }], [])).toEqual([])
  })

  it('checks a rule before saving', () => {
    const parse = (v: string) => { const n = Number(v.replace(',', '.')); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null }
    const ok = checkRule({ pattern: '  Sportclub ', min: '', max: '120,50', category: 'f', tag: '', annual: true }, parse)
    expect(ok).toEqual({ pattern: 'sportclub', min_cents: null, max_cents: 12050, category_id: 'f', subcategory_id: null, tag_id: null, annual_fee: true })
    expect(checkRule({ pattern: 'sportclub', min: '', max: '', category: 'f', sub: 's1', tag: '', annual: false }, parse)).toMatchObject({ subcategory_id: 's1' })
    for (const bad of [{ pattern: 'a' }, { pattern: 'x'.repeat(61) }, { min: 'abc' }, { max: '-1' }, { min: '50', max: '10' }, { category: '' }])
      expect(typeof checkRule({ pattern: 'sportclub', min: '', max: '', category: 'f', tag: '', annual: false, ...bad }, parse)).toBe('string')
  })
})

describe('tidy up Other', () => {
  const C = (id: string, name: string): Category => ({ id, name, emoji: '•', budget_cents: 0, archived: false })
  const cats = [C('g', 'Groceries'), C('e', 'Eating out'), C('f', 'Fun'), C('o', 'Other')]
  const x = (id: string, note: string, o: Record<string, unknown> = {}) => ({ id, note, amount_cents: 1000, spent_on: '2026-11-0' + id.slice(-1), category_id: 'o', tag_ids: [] as string[], annual_fee: false, ...o })
  const rule = (pattern: string, category_id: string, o: Partial<Rule> = {}): Rule => ({ id: pattern, pattern, min_cents: null, max_cents: null, category_id, tag_id: null, annual_fee: false, status: 'on', ...o })
  const none = new Map()

  it('finds the expenses in Other that something can place, newest first, and counts the rest', () => {
    const r = tidyCandidates([x('a1', 'Lidl Berlin'), x('a3', 'Netflix.com'), x('a2', 'Qwerty Holdings'), x('a4', '', {}), x('b5', 'Lidl', { category_id: 'g' })], cats, 'o', none, [])
    expect(r.rows.map(c => [c.id, c.categoryId, c.source])).toEqual([['a3', 'f', 'keyword'], ['a1', 'g', 'keyword']])
    expect(r.none).toBe(2) // an unknown shop and an empty note; the one already in Groceries is not looked at
  })
  it('never suggests Other, and what was filed in Other teaches nothing', () => {
    const h = buildHistory([...Array(4)].map(() => ({ note: 'Zeta Corner', category_id: 'o' })))
    expect(tidyCandidates([x('a1', 'Zeta Corner')], cats, 'o', h, [rule('zeta corner', 'o')]).rows).toEqual([])
  })
  it('uses the family rules, with their tag and annual-fee flag, adding the tag only when the expense does not have it yet', () => {
    const rules = [rule('sportclub', 'f', { tag_id: 'tag1', annual_fee: true })]
    const r = tidyCandidates([x('a1', 'Sportclub'), x('a2', 'Sportclub', { tag_ids: ['mine', 'tag1'] }), x('a3', 'Sportclub', { annual_fee: true })], cats, 'o', none, rules).rows
    const by = Object.fromEntries(r.map(c => [c.id, c]))
    expect(by.a1).toMatchObject({ categoryId: 'f', tagId: 'tag1', annualFee: true, source: 'rule' })
    expect(by.a2.tagId).toBeNull(); expect(by.a3.annualFee).toBe(false)
  })
  it('groups the changes so a request moves many rows, and undo restores each one exactly', () => {
    const rules = [rule('sportclub', 'f', { tag_id: 'tag1', annual_fee: true })]
    const rows = tidyCandidates([x('a1', 'Lidl'), x('a2', 'Lidl Berlin'), x('a3', 'Sportclub'), x('a4', 'Sportclub', { tag_ids: ['mine', 'tag1'] })], cats, 'o', none, rules).rows
    const go = applyBatches(rows)
    expect(go).toHaveLength(3)
    expect(go.find(b => b.patch.category_id === 'g')).toEqual({ patch: { category_id: 'g' }, ids: ['a2', 'a1'] })
    expect(go.find(b => b.ids.includes('a3'))!.patch).toEqual({ category_id: 'f', annual_fee: true })
    expect(go.find(b => b.ids.includes('a3'))!.addTag).toBe('tag1')
    expect(go.find(b => b.ids.includes('a4'))!.patch).toEqual({ category_id: 'f', annual_fee: true }) // already has the tag
    expect(go.find(b => b.ids.includes('a4'))!.addTag).toBeUndefined()
    const back = undoBatches(rows)
    expect(back.find(b => b.ids.includes('a3'))!.patch).toEqual({ category_id: 'o', annual_fee: false })
    expect(back.find(b => b.ids.includes('a3'))!.removeTag).toBe('tag1') // takes off the tag it added
    expect(back.find(b => b.ids.includes('a4'))!.removeTag).toBeUndefined() // never touches a tag it did not set
    expect(back.flatMap(b => b.ids).sort()).toEqual(['a1', 'a2', 'a3', 'a4'])
  })
  it('keeps the confidence, so only the sure ones can be ticked to start with', () => {
    const h = buildHistory([{ note: 'Kramer Corner', category_id: 'e' }, { note: 'Kramer Corner', category_id: 'e' }])
    expect(tidyCandidates([x('a1', 'Kramer Corner')], cats, 'o', h, []).rows[0]).toMatchObject({ categoryId: 'e', confidence: 'medium', source: 'history' })
  })
})

describe('pie layout', () => {
  const sl = (id: string, cents: number, pct: number) => ({ id, name: id, cents, pct, color: '#000' })
  const five = [sl('Groceries', 72000, 31.9), sl('Transport', 48000, 21.2), sl('Kids', 41000, 18.2), sl('Eating out', 36000, 15.9), sl('Leisure', 29000, 12.8)]

  it('draws one slice per category, in order, starting at the top and going clockwise', () => {
    const p = pieLayout(five)
    expect(p.slices.map(s => s.id)).toEqual(['Groceries', 'Transport', 'Kids', 'Eating out', 'Leisure'])
    expect(p.slices[0].d.startsWith('M170 122 L170 44')).toBe(true) // centre, then straight up
    expect(p.slices.every(s => s.d.endsWith('Z'))).toBe(true)
  })
  it('the first slice ends where its share says (31.9% of the circle)', () => {
    const d = pieLayout(five).slices[0].d
    const m = /A78 78 0 0 1 ([\d.]+) ([\d.]+) Z/.exec(d)!
    const a = (31.9 / 100) * 2 * Math.PI // clockwise from the top
    expect(Number(m[1])).toBeCloseTo(170 + 78 * Math.sin(a), 0); expect(Number(m[2])).toBeCloseTo(122 - 78 * Math.cos(a), 0)
  })
  it('uses the large-arc flag only for a slice over half', () => {
    const p = pieLayout([sl('big', 70, 70), sl('small', 30, 30)])
    expect(p.slices[0].d).toContain('A78 78 0 1 1'); expect(p.slices[1].d).toContain('A78 78 0 0 1')
  })
  it('a single category is a whole circle, labelled on the right', () => {
    const p = pieLayout([sl('Only', 500, 100)])
    expect(p.slices).toHaveLength(1); expect(p.slices[0].d).toContain('A78 78 0 1 1'); expect(p.slices[0].label.pct).toBe('100.0%')
  })
  it('every slice has a leader line, a name and its share, on the side it points to', () => {
    const p = pieLayout(five)
    expect(p.slices.map(s => s.label.side)).toEqual(['r', 'r', 'l', 'l', 'l'])
    expect(p.slices.map(s => s.label.pct)).toEqual(['31.9%', '21.2%', '18.2%', '15.9%', '12.8%'])
    for (const s of p.slices) expect(s.label.line.split(' ')).toHaveLength(3)
  })
  it('keeps labels on one side apart and inside the picture, even for tiny neighbouring slices', () => {
    const tiny = pieLayout([sl('a', 1000, 40), sl('b', 30, 3), sl('c', 30, 3), sl('d', 30, 3), sl('e', 30, 3), sl('f', 1000, 48)])
    for (const side of ['l', 'r'] as const) {
      const ys = tiny.slices.filter(s => s.label.side === side).map(s => s.label.y).sort((a, b) => a - b)
      for (let i = 1; i < ys.length; i++) expect(ys[i] - ys[i - 1]).toBeGreaterThanOrEqual(28)
      for (const y of ys) { expect(y).toBeGreaterThanOrEqual(14); expect(y).toBeLessThanOrEqual(p0(tiny).height - 18) }
    }
  })
  it('never puts a label on the pie, whatever the slices look like', () => {
    const cx = 170, cy = 122, r = 78
    const sets = [
      five, [sl('a', 1000, 40), sl('b', 30, 3), sl('c', 30, 3), sl('d', 30, 3), sl('e', 30, 3), sl('f', 1000, 48)],
      [sl('a', 1, 1), sl('b', 98, 98), sl('c', 1, 1)], // a thin slice at the top, a big one, a thin one at the end
      [sl('a', 50, 50), sl('b', 1, 0.5), sl('c', 1, 0.5), sl('d', 48, 49)], // thin slices straight up and straight down
      Array.from({ length: 8 }, (_, i) => sl('n' + i, 100 + i * 10, 12)), Array.from({ length: 12 }, (_, i) => sl('m' + i, 100, 8)),
      [sl('a', 3, 3), sl('b', 97, 97)],
    ]
    for (const items of sets) {
      for (const s of pieLayout(items).slices) {
        const { x, y, side } = s.label
        // the box of the two text lines, from the label's start in the direction the text runs (60 px is a short name)
        const x0 = side === 'r' ? x : x - 60, x1 = side === 'r' ? x + 60 : x, y0 = y - 13, y1 = y + 15
        const nx = Math.min(Math.max(cx, x0), x1), ny = Math.min(Math.max(cy, y0), y1) // nearest point of the box to the centre
        expect(Math.hypot(nx - cx, ny - cy), `${s.id} of ${items.length}`).toBeGreaterThan(r)
      }
    }
  })
  it('shortens long names and ignores empty slices', () => {
    const p = pieLayout([sl('A very long category name indeed', 100, 50), sl('Empty', 0, 0), sl('B', 100, 50)])
    expect(p.slices).toHaveLength(2); expect(p.slices[0].label.name).toBe('A very long categ…')
    expect(pieLayout([]).slices).toEqual([]); expect(pieLayout([sl('Zero', 0, 0)]).slices).toEqual([])
  })
})
const p0 = (p: { height: number }) => p

describe('budget hint', () => {
  it('says how much is left, with a bar', () => {
    expect(budgetHint(72000, 100000, false)).toEqual({ pct: 72, state: 'ok', text: '€280 left of €1,000' })
    expect(budgetHint(0, 5000, false)).toMatchObject({ pct: 0, state: 'ok' })
  })
  it('is "nearly used" from 80%', () => {
    expect(budgetHint(48000, 60000, false)).toEqual({ pct: 80, state: 'near', text: '€120 left of €600, nearly used' })
    expect(budgetHint(47999, 60000, false)!.state).toBe('ok')
    expect(budgetHint(60000, 60000, false)).toMatchObject({ pct: 100, state: 'near', text: '€0 left of €600, nearly used' })
  })
  it('says when it is over, and caps the bar at 100%', () => {
    expect(budgetHint(36000, 30000, false)).toEqual({ pct: 100, state: 'over', text: '€60 over its €300 budget' })
    expect(budgetHint(150000, 30000, false)!.pct).toBe(100)
  })
  it('words a finished month as a result', () => {
    expect(budgetHint(81000, 100000, true)).toEqual({ pct: 81, state: 'near', text: 'Ended €190 under its €1,000 budget' })
    expect(budgetHint(33000, 30000, true)).toEqual({ pct: 100, state: 'over', text: 'Ended €30 over its €300 budget' })
  })
  it('shows nothing for a category without a budget', () => { expect(budgetHint(5000, 0, false)).toBeNull(); expect(budgetHint(5000, -1, true)).toBeNull() })
  it('keeps cents when they matter', () => { expect(budgetHint(1050, 2000, false)!.text).toBe('€9.50 left of €20') })
})

describe('chart choice', () => {
  const store = (mem: Record<string, string>) => { ;(globalThis as unknown as { window: unknown }).window = { localStorage: { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v }, removeItem: (k: string) => { delete mem[k] } } } }
  it('is the pie unless the person chose otherwise', () => {
    store({}); expect(readChart()).toBe('pie')
    store({ 'ff-review-chart': 'bars' }); expect(readChart()).toBe('bars')
    store({ 'ff-review-chart': 'flow' }); expect(readChart()).toBe('flow')
    store({ 'ff-review-chart': 'nonsense' }); expect(readChart()).toBe('pie')
  })
  it('survives blocked storage', () => {
    const boom = () => { throw new Error('blocked') }
    ;(globalThis as unknown as { window: unknown }).window = { localStorage: { getItem: boom, setItem: boom, removeItem: boom } }
    expect(readChart()).toBe('pie')
  })
})

describe('flow diagram with a tags level', () => {
  const cat = [{ id: 'g', name: 'Groceries', color: '#0f766e', cents: 72000, pct: 31.9 }, { id: 't', name: 'Transport', color: '#3b6fd4', cents: 48000, pct: 21.2 }]
  const tags = [{ id: 'g/w', name: 'Weekly shop', color: '#0f766e', cents: 54000, pct: 75 }, { id: 'g/p', name: 'Party', color: '#0f766e', cents: 10000, pct: 14 }, { id: 'g/n', name: 'No tag', color: '#0f766e', cents: 8000, pct: 11 }]
  const f = flowLayout(cat, { width: 760, bodyHeight: 380, gap: 14, pad: 17, col2: 270, col3: 540, detail: { id: 'g', items: tags } })

  it('opens up the picked category on a third level, drawn to the same scale', () => {
    expect(f.detail).not.toBeNull()
    const scale = f.nodes[0].h / 72000
    expect(f.detail!.nodes.map(n => n.h)).toEqual(tags.map(t => Math.round(t.cents * scale * 100) / 100))
    expect(f.detail!.nodes.map(n => n.name)).toEqual(['Weekly shop', 'Party', 'No tag'])
    expect(f.detail!.x).toBe(540); expect(f.rightX).toBe(270)
  })
  it('starts at the top of the picked block and keeps small gaps between the parts', () => {
    const picked = f.nodes[0], d = f.detail!.nodes
    expect(d[0].y).toBe(picked.y)
    expect(d[1].y - (d[0].y + d[0].h)).toBeGreaterThanOrEqual(4)
    expect(f.detail!.ribbons).toHaveLength(3)
  })
  it('the parts add up to the category, so the ribbons use all of its block', () => {
    const total = f.detail!.nodes.reduce((a, n) => a + n.h, 0)
    expect(Math.abs(total - f.nodes[0].h)).toBeLessThan(0.1)
  })
  it('has no third level without a pick, or for an unknown pick', () => {
    expect(flowLayout(cat).detail).toBeNull()
    expect(flowLayout(cat, { detail: { id: 'nope', items: tags } }).detail).toBeNull()
  })
  it('stays inside the picture when the category sits low and has many parts', () => {
    const many = Array.from({ length: 6 }, (_, i) => ({ id: 't/' + i, name: 'part ' + i, color: '#000', cents: 8000, pct: 16.6 }))
    const g = flowLayout(cat, { width: 760, bodyHeight: 380, gap: 14, pad: 17, col2: 270, col3: 540, detail: { id: 't', items: many } })
    const bottom = Math.max(...g.detail!.nodes.map(n => n.y + n.h))
    expect(bottom).toBeLessThanOrEqual(g.height)
  })
})

describe('tag filter (several tags at once)', () => {
  const rows = [{ id: 1, tag_ids: ['a'] }, { id: 2, tag_ids: ['b'] }, { id: 3, tag_ids: [] }, { id: 4, tag_ids: ['c'] }, { id: 5 }, { id: 6, tag_ids: ['a', 'b'] }]
  it('shows everything when nothing is chosen', () => { expect(filterByTags(rows, []).map(r => r.id)).toEqual([1, 2, 3, 4, 5, 6]) })
  it('one tag shows only its expenses', () => { expect(filterByTags(rows, ['a']).map(r => r.id)).toEqual([1, 6]) })
  it('several tags narrow it: only expenses with ALL the chosen tags', () => {
    expect(filterByTags(rows, ['a', 'b']).map(r => r.id)).toEqual([6])
    expect(filterByTags(rows, ['b', 'a', 'c'])).toEqual([])
  })
  it('"No tag" stands alone: it matches untagged expenses, and a missing tag list too', () => {
    expect(filterByTags(rows, [NO_TAG_CHOICE]).map(r => r.id)).toEqual([3, 5])
  })
  it('choosing No tag clears the tags, and choosing a tag clears No tag', () => {
    expect(toggleChoice(['a', 'b'], NO_TAG_CHOICE)).toEqual([NO_TAG_CHOICE]); expect(toggleChoice([NO_TAG_CHOICE], 'a')).toEqual(['a'])
    expect(toggleChoice([NO_TAG_CHOICE], NO_TAG_CHOICE)).toEqual([])
  })
  it('a tag nobody uses matches nothing', () => { expect(filterByTags(rows, ['zzz'])).toEqual([]) })
  it('splits a choice for the database', () => {
    expect(splitChoice(['a', NO_TAG_CHOICE, 'b'])).toEqual({ ids: ['a', 'b'], untagged: true }); expect(splitChoice([])).toEqual({ ids: [], untagged: false })
  })
  it('toggles a choice on and off', () => { expect(toggleChoice([], 'a')).toEqual(['a']); expect(toggleChoice(['a', 'b'], 'a')).toEqual(['b']) })
  it('describes a choice in words', () => {
    const tags = [{ id: 'a', name: 'Vietnam trip' }, { id: 'b', name: 'Party' }, { id: 'c', name: 'Kitchen' }]
    expect(describeChoice([], tags)).toBe(''); expect(describeChoice(['a'], tags)).toBe('#Vietnam trip')
    expect(describeChoice(['a', 'b'], tags)).toBe('#Vietnam trip and #Party'); expect(describeChoice(['a', 'b', 'c'], tags)).toBe('#Vietnam trip, #Party and #Kitchen')
    expect(describeChoice(['b', NO_TAG_CHOICE], tags)).toBe('#Party and no tag'); expect(describeChoice(['gone'], tags)).toBe('') // a deleted tag is left out
  })
})

import { screenOf } from './usage'
describe('usage screens', () => {
  it('maps addresses to the counted screens', () => {
    expect(screenOf('/')).toBe('home'); expect(screenOf('/review')).toBe('review'); expect(screenOf('/review/x')).toBe('review')
    expect(screenOf('/plan')).toBe('plan'); expect(screenOf('/jars')).toBe('jars'); expect(screenOf('/goals')).toBe('goals'); expect(screenOf('/settings')).toBe('settings')
  })
  it('counts nothing for other addresses', () => { expect(screenOf('/budgets')).toBeNull(); expect(screenOf('/nope')).toBeNull(); expect(screenOf('/reviewer')).toBeNull() })
})

import { toCsv, safeCell, expenseRows, kindOf, fileName, categoryRows, billRows } from './exportCsv'
describe('data export', () => {
  it('safeCell neutralises text a spreadsheet would run as a formula', () => {
    expect(safeCell('=SUM(A1)')).toBe("'=SUM(A1)"); expect(safeCell('+1')).toBe("'+1"); expect(safeCell('-2')).toBe("'-2"); expect(safeCell('@x')).toBe("'@x")
    expect(safeCell('Lidl')).toBe('Lidl'); expect(safeCell('')).toBe('')
  })
  it('toCsv quotes commas, quotes and line breaks, starts with a BOM and ends with a line break', () => {
    const csv = toCsv(['a', 'b'], [['x, y', 'say "hi"'], ['two\nlines', 3.5]])
    expect(csv).toBe('﻿a,b\r\n"x, y","say ""hi"""\r\n"two\nlines",3.5\r\n')
  })
  it('expenseRows writes euros with two decimals, names instead of ids, and tags together', () => {
    const rows = expenseRows(
      [{ id: 'e1', member_id: 'p1', category_id: 'g', amount_cents: 1250, note: '=evil', spent_on: '2026-11-03', tag_ids: ['t1', 't2'], created_at: '2026-11-03T10:00:00Z', receipt_path: 'f/e1/x.jpg' },
       { id: 'e2', member_id: 'zz', category_id: null, amount_cents: 5, note: '', spent_on: '2026-11-04', bill_id: 'b', monthly_fee: true }],
      [{ id: 'g', name: 'Groceries', emoji: '', budget_cents: 0 }], [{ user_id: 'p1', display_name: 'Mum' }], [{ id: 't1', name: 'Trip' }, { id: 't2', name: 'Kitchen' }])
    expect(rows[0]).toEqual(['2026-11-03', '12.50', 'Groceries', '', '=evil', 'Trip; Kitchen', 'Mum', 'everyday', 'yes', '2026-11-03', ''])
    expect(rows[1]).toEqual(['2026-11-04', '0.05', '', '', '', '', '', 'monthly bill', 'no', '', ''])
    expect(toCsv(['x'], [[rows[0][4]]])).toContain("'=evil")
    const withSub = expenseRows([{ id: 'e3', member_id: 'p1', category_id: 'g', subcategory_id: 's1', amount_cents: 100, note: 'x', spent_on: '2026-11-05' }], [{ id: 'g', name: 'Groceries', emoji: '', budget_cents: 0 }], [], [], [{ id: 's1', name: 'Bakery' }])
    expect(withSub[0].slice(2, 4)).toEqual(['Groceries', 'Bakery'])
  })
  it('names the kind of spending', () => {
    expect(kindOf({})).toBe('everyday'); expect(kindOf({ annual_fee: true })).toBe('annual fee')
    expect(kindOf({ bill_id: 'b', monthly_fee: false })).toBe('yearly bill'); expect(kindOf({ bill_id: 'b', monthly_fee: true })).toBe('monthly bill')
  })
  it('categories, bills and the file name', () => {
    expect(categoryRows([{ id: 'a', name: 'Fun', emoji: '', budget_cents: 5000, archived: true }])).toEqual([['Fun', '', '50.00', 'yes']])
    expect(categoryRows([{ id: 'a', name: 'Home', emoji: '', budget_cents: 30000 }], [{ category_id: 'a', name: 'Internet', budget_cents: 4500, archived: false }, { category_id: 'zz', name: 'Other', budget_cents: 1, archived: false }])).toEqual([['Home', '', '300.00', 'no'], ['Home', 'Internet', '45.00', 'no']])
    expect(billRows([{ id: 'b', name: 'Car insurance', category_id: null, amount_cents: 62000, times_per_year: 1, due_month: 3, due_day: 12, archived: false, created_at: '' }])).toEqual([['Car insurance', '620.00', 'Once a year', 'Mar', 12, '620.00', 'no']])
    expect(fileName('expenses', new Date(2026, 10, 28))).toBe('familyfinance-expenses-2026-11-28.csv')
  })
})

import { moveToMonth, monthChoices, nextMonthKey, dateProblem, describeShift, planMoves, groupBy, monthName } from './moveMonth'
describe('moving expenses to another month', () => {
  const T = '2026-11-29'
  it('keeps the day', () => { expect(moveToMonth('2026-10-12', '2026-09', T)).toBe('2026-09-12') })
  it('uses the last day when the month is shorter', () => {
    expect(moveToMonth('2026-10-31', '2026-09', T)).toBe('2026-09-30')
    expect(moveToMonth('2026-03-31', '2026-02', T)).toBe('2026-02-28'); expect(moveToMonth('2028-03-31', '2028-02', '2028-06-01')).toBe('2028-02-29') // a leap year
  })
  it('never goes past today, even inside this month', () => {
    expect(moveToMonth('2026-10-31', '2026-11', T)).toBe('2026-11-29'); expect(moveToMonth('2026-10-15', '2026-11', T)).toBe('2026-11-15')
  })
  it('crosses a year', () => { expect(moveToMonth('2026-01-31', '2025-12', T)).toBe('2025-12-31'); expect(moveToMonth('2025-12-31', '2026-02', T)).toBe('2026-02-28') })
  it('offers this month and 24 back, newest first, and names the next month as not yet', () => {
    const c = monthChoices(T); expect(c).toHaveLength(25); expect(c[0]).toEqual({ key: '2026-11', label: 'November 2026' }); expect(c[1].key).toBe('2026-10'); expect(c[24].key).toBe('2024-11')
    expect(monthChoices('2026-01-15')[1].key).toBe('2025-12'); expect(nextMonthKey(T)).toBe('2026-12'); expect(nextMonthKey('2026-12-31')).toBe('2027-01')
    expect(monthName('2026-09')).toBe('September 2026')
  })
  it('checks an exact date: real, inside the month, not in the future', () => {
    expect(dateProblem('2026-09-30', '2026-09', T)).toBeNull()
    expect(dateProblem('2026-10-01', '2026-09', T)).toContain('September 2026'); expect(dateProblem('2026-11-30', '2026-11', T)).toContain('future')
    expect(dateProblem('', '2026-09', T)).toBe('Enter a date.'); expect(dateProblem('2026-02-30', '2026-02', T)).toBe('Enter a date.')
  })
  it('describes a shift, with the year only when it differs', () => {
    expect(describeShift('2026-10-31', '2026-09-30')).toBe('31 Oct → 30 Sep'); expect(describeShift('2026-01-05', '2025-12-31')).toBe('5 Jan 2026 → 31 Dec 2025')
  })
  it('plans a bulk move: each keeps its day, unchanged ones are left out, or all get one date', () => {
    const items = [{ id: 'a', spent_on: '2026-10-31' }, { id: 'b', spent_on: '2026-10-12' }, { id: 'c', spent_on: '2026-09-12' }]
    expect(planMoves(items, '2026-09', T)).toEqual([{ id: 'a', from: '2026-10-31', to: '2026-09-30' }, { id: 'b', from: '2026-10-12', to: '2026-09-12' }])
    expect(planMoves(items, '2026-09', T, '2026-09-05').map(m => m.to)).toEqual(['2026-09-05', '2026-09-05', '2026-09-05'])
    const by = groupBy(planMoves(items, '2026-09', T, '2026-09-05'), m => m.to); expect([...by.keys()]).toEqual(['2026-09-05']); expect(by.get('2026-09-05')).toEqual(['a', 'b', 'c'])
  })
})

import { subDetails } from './breakdown'
import { activeSubs, budgetProblem, plannedCents, roomCents, type Subcategory } from './subcategories'
describe('subcategories', () => {
  const S = (id: string, category_id: string, name: string, budget_cents = 0, archived = false): Subcategory => ({ id, category_id, name, budget_cents, archived })
  const subs = [S('e', 'h', 'Electricity', 9000), S('i', 'h', 'Internet', 4500), S('o', 'h', 'Old', 3000, true), S('b', 'g', 'Bakery', 0)]
  it('lists the ones that can be chosen for a category', () => {
    expect(activeSubs(subs, 'h').map(x => x.name)).toEqual(['Electricity', 'Internet']); expect(activeSubs(subs, null)).toEqual([]); expect(activeSubs(subs, 'zz')).toEqual([])
  })
  it('plans and rooms: archived ones plan nothing, and a subcategory does not count against itself', () => {
    expect(plannedCents(subs, 'h')).toBe(13500)
    expect(roomCents({ budget_cents: 30000 }, subs, 'h')).toBe(16500)
    expect(roomCents({ budget_cents: 30000 }, subs, 'h', 'e')).toBe(25500)
    expect(roomCents({ budget_cents: 10000 }, subs, 'h')).toBe(-3500) // can already be over (a category budget lowered before subcategories existed)
  })
  it('words the refusals', () => {
    expect(budgetProblem('subcategory_budget_over', 5000, 'Home')).toBe('Too much: €50 is left to plan in Home. Use that or less, or raise the category\'s budget first.')
    expect(budgetProblem('subcategory_budget_over', -200, 'Home')).toContain('€0 is left')
    expect(budgetProblem('category_budget_under', undefined, 'Home')).toContain('cannot have a budget below')
    expect(budgetProblem('something else')).toBeNull()
  })
  it('opens a category into subcategories with shares that add up to 100, budgets, and what has none', () => {
    const d = subDetails([{ sub: 'e', cents: 11000 }, { sub: 'i', cents: 4500 }, { sub: null, cents: 2000 }, { sub: 'o', cents: 500 }], subs, 'h')!
    expect(d.map(x => [x.name, x.cents, x.budget])).toEqual([['Electricity', 11000, 9000], ['Internet', 4500, 4500], ['Old (archived)', 500, 0], ['No subcategory', 2000, 0]]) // the one with none comes last
    expect(d.reduce((a, x) => a + x.pct, 0)).toBeCloseTo(100, 5); expect(d.every(x => x.sub)).toBe(true)
  })
  it('a subcategory with a budget but no spending still shows; one with neither does not; the yearly budget is twelve months', () => {
    const d = subDetails([{ sub: 'e', cents: 100 }], subs, 'h', 12)!
    expect(d.map(x => x.name)).toEqual(['Electricity', 'Internet']); expect(d[1]).toMatchObject({ cents: 0, budget: 54000 })
  })
  it('shows nothing when no subcategory is in use (tags are shown instead)', () => {
    expect(subDetails([{ sub: null, cents: 500 }], [S('x', 'h', 'Unused')], 'h')).toBeNull(); expect(subDetails([{ sub: null, cents: 5 }], subs, null)).toBeNull()
    expect(subDetails([{ sub: null, cents: 500 }], subs, 'zz')).toBeNull()
  })
  it('the month breakdown uses them in place of tags, only for categories that have them', () => {
    const cats = [{ id: 'h', name: 'Home', emoji: '', budget_cents: 30000 }, { id: 'g', name: 'Groceries', emoji: '', budget_cents: 0 }]
    const rows = [{ category_id: 'h', subcategory_id: 'e', tag_ids: ['t'], amount_cents: 11000, spent_on: '2026-11-03' }, { category_id: 'h', subcategory_id: null, tag_ids: [], amount_cents: 2000, spent_on: '2026-11-04' }, { category_id: 'g', subcategory_id: null, tag_ids: ['t'], amount_cents: 500, spent_on: '2026-11-04' }]
    const b = breakdown(rows, null, cats, [{ id: 't', name: 'Trip' }], subs)
    const home = b.slices.find(x => x.name === 'Home')!, groc = b.slices.find(x => x.name === 'Groceries')!
    expect(home.bySub).toBe(true); expect(home.detailTitle).toBe('Subcategories in Home'); expect(home.details.map(d => d.name)).toEqual(['Electricity', 'Internet', 'No subcategory'])
    expect(groc.bySub).toBeUndefined(); expect(groc.details.map(d => d.name)).toEqual(['Trip']) // Bakery has no spending and no budget, so tags stay
  })
  it('the year breakdown opens categories into subcategories too, with yearly budgets', () => {
    const cats = [{ id: 'h', name: 'Home', emoji: '', budget_cents: 30000 }]
    const y = yearBreakdown([{ month: 1, category_id: 'h', subcategory_id: 'e', is_bill: false, total_cents: 9000 }, { month: 2, category_id: 'h', subcategory_id: null, is_bill: false, total_cents: 1000 }], cats, false, subs)
    expect(y.slices[0].bySub).toBe(true); expect(y.slices[0].details[0]).toMatchObject({ name: 'Electricity', cents: 9000, budget: 108000 })
    expect(yearBreakdown([{ month: 1, category_id: 'h', subcategory_id: 'e', is_bill: false, total_cents: 9000 }], cats).slices[0].details).toEqual([]) // without subcategories nothing changes
  })
})

import { ruleTargets, applyRuleBatches, undoRuleBatches } from './ruleApply'
describe('applying a new rule to earlier expenses', () => {
  const rule = { pattern: 'edf', min_cents: null, max_cents: null, category_id: 'h', subcategory_id: 'se', tag_id: 't1', annual_fee: false }
  const e = (id: string, note: string, o: Record<string, unknown> = {}) => ({ id, note, amount_cents: 1000, spent_on: '2026-11-0' + id.slice(-1), category_id: 'x', subcategory_id: null, tag_ids: [], annual_fee: false, ...o })
  const list = [e('e1', 'PRLV EDF ENERGIE'), e('e2', 'Lidl'), e('e3', 'edf', { category_id: 'h', subcategory_id: 'se', tag_ids: ['t1'] }), e('e4', 'EDF again', { category_id: 'h', subcategory_id: null, tag_ids: ['t1'] }), e('e5', '')]
  it('offers only what matches and would change, newest first', () => {
    const t = ruleTargets(list, rule)
    expect(t.map(x => x.id)).toEqual(['e4', 'e1']) // e3 already has everything, Lidl does not match, e5 has no note
    expect(t[1]).toMatchObject({ categoryId: 'h', subcategoryId: 'se', tagId: 't1', annualFee: false, prev: { category_id: 'x', subcategory_id: null, annual_fee: false } })
    expect(t[0]).toMatchObject({ tagId: null }) // it already carries the tag; only the subcategory is new
  })
  it('a rule without a subcategory keeps the subcategory while the category stays, and clears it when it moves', () => {
    const r = { ...rule, subcategory_id: null, tag_id: null }
    const t = ruleTargets([e('e1', 'edf', { category_id: 'h', subcategory_id: 'si' }), e('e2', 'edf', { category_id: 'x', subcategory_id: 'zz' })], r)
    expect(t.map(x => x.id)).toEqual(['e2']) // the first already is in Home: nothing to change
    expect(t[0].subcategoryId).toBeNull(); expect(t[0].prev.subcategory_id).toBe('zz')
  })
  it('annual fees and a full set of tags', () => {
    const r = { ...rule, category_id: 'x', subcategory_id: null, tag_id: 't9', annual_fee: true }
    const full = e('e1', 'edf', { tag_ids: ['a', 'b', 'c', 'd', 'e'] }), fee = e('e2', 'edf', { annual_fee: true }), plain = e('e3', 'edf')
    const t = ruleTargets([full, fee, plain], r)
    expect(t.find(x => x.id === 'e1')).toMatchObject({ tagId: null, annualFee: true }) // no room for a sixth tag
    expect(t.find(x => x.id === 'e2')).toMatchObject({ tagId: 't9', annualFee: false })
    expect(t.find(x => x.id === 'e3')).toMatchObject({ tagId: 't9', annualFee: true })
  })
  it('amount limits count', () => {
    expect(ruleTargets([e('e1', 'edf', { amount_cents: 500 }), e('e2', 'edf', { amount_cents: 5000 })], { ...rule, min_cents: 1000, tag_id: null }).map(x => x.id)).toEqual(['e2'])
  })
  it('batches apply and undo exactly, grouped by the change', () => {
    const t = ruleTargets(list, rule)
    const a = applyRuleBatches(t), u = undoRuleBatches(t)
    expect(a.map(b => [b.patch, b.ids, b.addTag])).toEqual([[{ category_id: 'h', subcategory_id: 'se' }, ['e4'], undefined], [{ category_id: 'h', subcategory_id: 'se' }, ['e1'], 't1']])
    expect(u.map(b => [b.patch, b.ids, b.removeTag])).toEqual([[{ category_id: 'h', subcategory_id: null }, ['e4'], undefined], [{ category_id: 'x', subcategory_id: null }, ['e1'], 't1']])
  })
})

describe('wide Home: this month against last month', () => {
  const x = (spent_on: string, amount_cents: number, o: Record<string, unknown> = {}) => ({ spent_on, amount_cents, bill_id: null, monthly_fee: false, annual_fee: false, ...o })
  it('counts everyday spending up to the given day, leaving yearly bills and annual fees out', () => {
    const rows = [x('2026-11-02', 1000), x('2026-11-03', 500), x('2026-11-04', 900), x('2026-11-03', 7000, { bill_id: 'b' }), x('2026-11-03', 300, { annual_fee: true }), x('2026-11-03', 200, { bill_id: 'b', monthly_fee: true })]
    expect(everydayThrough(rows, 3)).toBe(1700) // a monthly fee counts, a yearly bill and an annual fee do not, and the 4th is after the cut
    expect(everydayThrough(rows, 31)).toBe(2600)
  })
  it('compares the current month with the same days of the month before', () => {
    const c = compareMonths([x('2026-12-01', 4000)], [x('2026-11-02', 3000), x('2026-11-20', 9000)], new Date(2026, 11, 1), new Date(2026, 11, 3))
    expect(c).toMatchObject({ current: true, day: 3, thisCents: 4000, lastCents: 3000, thisLabel: 'Dec so far', lastLabel: 'Nov, to the 3rd' })
  })
  it('compares whole months for a finished month', () => {
    const c = compareMonths([x('2026-10-30', 100)], [x('2026-09-29', 50)], new Date(2026, 9, 1), new Date(2026, 11, 3))
    expect(c).toMatchObject({ current: false, thisCents: 100, lastCents: 50, thisLabel: 'Oct', lastLabel: 'Sept' })
  })
  it('writes ordinals', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 30].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '30th'])
  })
})

describe('category page: spending by day', () => {
  it('adds each day up, index 0 being the 1st, and ignores days outside the month', () => {
    const r = spendByDay([{ spent_on: '2026-11-01', amount_cents: 100 }, { spent_on: '2026-11-01', amount_cents: 50 }, { spent_on: '2026-11-30', amount_cents: 7 }, { spent_on: '2026-11-31', amount_cents: 9 }], 30)
    expect(r).toHaveLength(30); expect(r[0]).toBe(150); expect(r[29]).toBe(7); expect(r.reduce((a, b) => a + b, 0)).toBe(157)
  })
})
