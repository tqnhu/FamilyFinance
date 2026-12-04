import { beforeEach, describe, expect, it, vi } from 'vitest'
import { skipKey, readSkipped, writeSkipped } from './tidySkip'
import { aiCandidate, blankCandidate, applyBatches, undoBatches, type Candidate } from './tidy'

const mem = new Map<string, string>()
beforeEach(() => {
  mem.clear()
  vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), clear: () => mem.clear() })
})

describe('skipKey', () => {
  it('treats the same shop with different numbers as one', () => {
    expect(skipKey('LIDL 1042 Berlin')).toBe(skipKey('Lidl 2251  Berlin'))
  })
  it('keeps different shops apart', () => expect(skipKey('Lidl')).not.toBe(skipKey('Aldi')))
})

describe('skipped list on this device', () => {
  it('round-trips per family', () => {
    writeSkipped('f1', ['lidl', 'aldi', 'lidl'])
    expect(readSkipped('f1')).toEqual(['lidl', 'aldi'])
    expect(readSkipped('f2')).toEqual([])
  })
  it('ignores damaged storage', () => {
    localStorage.setItem('ff-tidy-skip:f1', '{oops')
    expect(readSkipped('f1')).toEqual([])
    localStorage.setItem('ff-tidy-skip:f1', '[1,"a"]')
    expect(readSkipped('f1')).toEqual(['a'])
  })
})

describe('rows without a suggestion', () => {
  const e = { id: 'x', note: 'Qwerty', amount_cents: 500, spent_on: '2026-01-02', category_id: 'o', tag_ids: [] as string[], annual_fee: false }
  it('start with no category and a plain reason', () => {
    const b = blankCandidate(e)
    expect(b.categoryId).toBe('')
    expect(b.source).toBe('none')
    expect(b.why).toMatch(/No suggestion/)
  })
  it('send the subcategory only when it changed, and put the old one back on undo', () => {
    const base: Candidate = { ...blankCandidate({ ...e, subcategory_id: null } as never), categoryId: 'g', subId: 's1' }
    const [a] = applyBatches([base])
    expect(a.patch).toMatchObject({ category_id: 'g', subcategory_id: 's1' })
    const same = applyBatches([{ ...base, subId: null }])[0]
    expect('subcategory_id' in same.patch).toBe(false)
    expect(undoBatches([base])[0].patch).toMatchObject({ category_id: 'o', subcategory_id: null })
  })
  it('keeps the subcategory the AI chose', () => {
    const c = aiCandidate({ ...e, subcategory_id: null } as never, 'g', 'high', 'Supermarket', 's1')
    expect(c.subId).toBe('s1')
    expect(applyBatches([c])[0].patch).toMatchObject({ category_id: 'g', subcategory_id: 's1' })
  })
})
