import { describe, expect, it } from 'vitest'
import { usable } from './aiSuggest'
import { aiCandidate, tidyCandidates } from './tidy'
import { readRequest, sanitize, buildUser, MAX_ROWS } from '../../../supabase/functions/suggest-categories/logic'

const cats = [{ id: 'c1', archived: false }, { id: 'c2', archived: false }, { id: 'c3', archived: true }]
const subs = [{ id: 's1', category_id: 'c1', archived: false }, { id: 's2', category_id: 'c2', archived: false }, { id: 's3', category_id: 'c1', archived: true }]
const rows = [{ key: 1, note: 'a', cents: 100, date: '2026-01-01' }, { key: 2, note: 'b', cents: 100, date: '2026-01-01' }]

describe('AI suggestions on the screen', () => {
  it('keeps only known categories, and a subcategory only inside its own category', () => {
    const m = usable([
      { i: 1, category_id: 'c1', subcategory_id: 's1', confidence: 'high', reason: 'ok' },
      { i: 2, category_id: 'c1', subcategory_id: 's2', confidence: 'medium', reason: 'wrong sub' },
    ], rows, cats, subs)
    expect(m.get(1)).toMatchObject({ categoryId: 'c1', subcategoryId: 's1', confidence: 'high' })
    expect(m.get(2)).toMatchObject({ categoryId: 'c1', subcategoryId: null })
  })
  it('drops low confidence, unknown, archived and skipped categories and unknown rows', () => {
    const m = usable([
      { i: 1, category_id: 'c1', confidence: 'low', reason: '' }, { i: 2, category_id: 'zzz', confidence: 'high', reason: '' },
      { i: 9, category_id: 'c1', confidence: 'high', reason: '' }, { i: 2, category_id: 'c3', confidence: 'high', reason: '' },
    ], rows, cats, subs)
    expect(m.size).toBe(0)
    expect(usable([{ i: 1, category_id: 'c2', confidence: 'high', reason: '' }], rows, cats, subs, 'c2').size).toBe(0)
    expect(usable('junk', rows, cats, subs).size).toBe(0)
  })
  it('an archived subcategory is never applied', () => {
    expect(usable([{ i: 1, category_id: 'c1', subcategory_id: 's3', confidence: 'high', reason: '' }], rows, cats, subs).get(1)?.subcategoryId).toBeNull()
  })
})

describe('Tidy up Other with AI help', () => {
  const other = { id: 'o', name: 'Other', emoji: '', budget_cents: 0 }
  const food = { id: 'f', name: 'Groceries', emoji: '', budget_cents: 0 }
  const e = (id: string, note: string) => ({ id, note, amount_cents: 500, spent_on: '2026-01-02', category_id: 'o' })
  it('lists the expenses nothing could place, and turns an AI answer into a row to tick', () => {
    const r = tidyCandidates([e('1', 'zzqq unknown shop')], [other, food], 'o', new Map(), [])
    expect(r.left.map(x => x.id)).toEqual(['1'])
    const c = aiCandidate(r.left[0], 'f', 'high', 'Looks like a shop')
    expect(c).toMatchObject({ source: 'ai', categoryId: 'f', confidence: 'high', annualFee: false, tagId: null, prev: { category_id: 'o', annual_fee: false } })
    expect(aiCandidate(r.left[0], 'f', 'medium', '').why).toBe('Suggested by AI help.')
  })
})

describe('the edge function logic', () => {
  const good = { rows: [{ i: 0, note: '  SUMUP  *PHO  ', cents: 3240, date: '2026-12-03T10:00' }], categories: [{ id: 'a', name: 'Eating out', subs: [{ id: 'b', name: 'Coffee' }] }] }
  it('cleans a good request', () => {
    const r = readRequest(good) as { rows: { note: string; date: string }[] }
    expect(r.rows[0].note).toBe('SUMUP *PHO'); expect(r.rows[0].date).toBe('2026-12-03')
  })
  it('refuses a bad one', () => {
    expect(readRequest(null)).toHaveProperty('error')
    expect(readRequest({ rows: [], categories: good.categories })).toHaveProperty('error')
    expect(readRequest({ rows: Array.from({ length: MAX_ROWS + 1 }, (_, i) => ({ i, note: 'x', cents: 1, date: '2026-01-01' })), categories: good.categories })).toHaveProperty('error')
    expect(readRequest({ rows: [{ i: 'x', note: 'x', cents: 1, date: 'd' }], categories: good.categories })).toHaveProperty('error')
  })
  it('only the categories given can come back, one answer per row', () => {
    const req = readRequest(good) as { rows: never[]; cats: never[] }
    const out = sanitize({ suggestions: [{ i: 0, category_id: 'a', subcategory_id: 'b', confidence: 'high', reason: 'x'.repeat(500) }, { i: 0, category_id: 'zzz', confidence: 'high', reason: '' }] }, req.rows, req.cats)
    expect(out).toHaveLength(1); expect(out[0]).toMatchObject({ category_id: 'a', subcategory_id: 'b', confidence: 'high' }); expect(out[0].reason.length).toBeLessThanOrEqual(160)
    const bad = sanitize({ suggestions: [{ i: 0, category_id: 'zzz', confidence: 'high', reason: 'made up' }] }, req.rows, req.cats)
    expect(bad[0]).toMatchObject({ category_id: null, confidence: 'low' })
    expect(sanitize(null, req.rows, req.cats)[0].category_id).toBeNull()
  })
  it('sends only the text, amount and date, plus the category names', () => {
    const req = readRequest(good) as { rows: never[]; cats: never[] }
    const u = JSON.parse(buildUser(req.rows, req.cats))
    expect(Object.keys(u.transactions[0]).sort()).toEqual(['amount_eur', 'date', 'i', 'text'])
  })
})
