import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QUICK_KEEP_MS, QUICK_NOTE_MAX, cleanNote, findDuplicate, peekQuickAdd, quickAddAddress, quickAddLink, readQuickAdd, stashQuickAdd, takeQuickAdd, withoutQuickAdd } from './quickAdd'

const mem = new Map<string, string>()
beforeEach(() => {
  mem.clear()
  vi.stubGlobal('window', { localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) } })
})

describe('readQuickAdd', () => {
  it('is null unless the link says add=1', () => {
    expect(readQuickAdd('')).toBeNull(); expect(readQuickAdd('?amount=5')).toBeNull(); expect(readQuickAdd('?add=2&amount=5')).toBeNull(); expect(readQuickAdd('?month=2026-11')).toBeNull()
  })
  it('reads the amount and the note', () => {
    expect(readQuickAdd('?add=1&amount=12.50&note=Boulangerie%20Paul')).toEqual({ amount: '12.50', note: 'Boulangerie Paul', problem: null })
    expect(readQuickAdd('?add=1&amount=12,5&note=x')?.amount).toBe('12.50') // a comma, as a French phone writes it
  })
  it('accepts the shapes a phone gives an amount in', () => {
    for (const v of ['€12,50', '12,50 €', '12,50 €', '12.50 EUR', '12,50 euros']) expect(readQuickAdd(`?add=1&amount=${encodeURIComponent(v)}`)?.amount, v).toBe('12.50')
    expect(readQuickAdd('?add=1&amount=1.234,50')?.amount).toBe('1234.50')
  })
  it('never guesses an unclear amount: the form opens empty with a reason', () => {
    expect(readQuickAdd('?add=1&amount=1,000&note=x')).toMatchObject({ amount: '' })
    expect(readQuickAdd('?add=1&amount=1,000')?.problem).toContain('Type 1000 or 1.00')
    for (const v of ['', '0', '-5', 'abc', '1e3', '0x10', '5%20000']) {
      const q = readQuickAdd(`?add=1&amount=${v}&note=x`)
      expect(q?.amount, v).toBe(''); expect(q?.problem, v).toBe('We could not read an amount from the link. Type it in.')
    }
    expect(readQuickAdd('?add=1&note=x')?.problem).toBe('We could not read an amount from the link. Type it in.')
  })
})

describe('cleanNote', () => {
  it('makes one plain short line', () => {
    expect(cleanNote('  Shop \n\t name  ')).toBe('Shop name')
    expect(cleanNote('a' + String.fromCharCode(0x202e) + 'bc' + String.fromCharCode(0x2066) + 'd')).toBe('a bc d')
    expect(cleanNote('x'.repeat(500))).toHaveLength(QUICK_NOTE_MAX)
  })
  it('keeps markup as text (React shows it as text)', () => {
    expect(cleanNote('<b>hi</b>')).toBe('<b>hi</b>')
  })
})

describe('the kept copy while someone signs in', () => {
  it('is kept, peeked without being used up, and taken once', () => {
    stashQuickAdd('?add=1&amount=12.50&note=Shop', 1000)
    expect(peekQuickAdd('', 2000)).toEqual({ amount: '12.50', note: 'Shop', problem: null })
    expect(peekQuickAdd('', 2000)).not.toBeNull()
    expect(takeQuickAdd('', 3000)).toEqual({ amount: '12.50', note: 'Shop', problem: null })
    expect(takeQuickAdd('', 3000)).toBeNull()
  })
  it('expires after 30 minutes', () => {
    stashQuickAdd('?add=1&amount=5&note=x', 0)
    expect(peekQuickAdd('', QUICK_KEEP_MS)).not.toBeNull()
    expect(takeQuickAdd('', QUICK_KEEP_MS + 1)).toBeNull()
  })
  it('stores nothing for an ordinary address, and prefers the address over an old copy', () => {
    stashQuickAdd('?month=2026-11', 0); expect(mem.size).toBe(0)
    stashQuickAdd('?add=1&amount=5&note=old', 0)
    expect(takeQuickAdd('?add=1&amount=7&note=new', 10)?.note).toBe('new')
    expect(takeQuickAdd('', 10)).toBeNull() // the old copy went with it
  })
  it('ignores a damaged or odd stored value', () => {
    mem.set('ff-quick-add', '{nope'); expect(takeQuickAdd('', 1)).toBeNull()
    mem.set('ff-quick-add', JSON.stringify({ at: 1, q: { amount: 5, note: 1 } })); expect(takeQuickAdd('', 2)).toBeNull()
  })
  it('does not throw when storage is blocked', () => {
    vi.stubGlobal('window', { get localStorage(): never { throw new Error('blocked') } })
    expect(() => stashQuickAdd('?add=1&amount=5')).not.toThrow()
    expect(takeQuickAdd('')).toBeNull()
  })
})

describe('withoutQuickAdd', () => {
  it('removes only its own parts', () => {
    expect(withoutQuickAdd('?add=1&amount=12.50&note=Shop')).toBe('')
    expect(withoutQuickAdd('?month=2026-11&add=1&amount=5&note=x')).toBe('?month=2026-11')
  })
})

describe('quickAddLink and findDuplicate', () => {
  it('builds the link with the two variables left for Shortcuts', () => {
    expect(quickAddLink('https://example.test')).toBe('https://example.test/#add=1&amount=[Amount]&note=[Merchant]')
  })
  it('finds the same note, ignoring case and spacing', () => {
    const rows = [{ note: 'Lunch', at: 1 }, { note: 'boulangerie  paul ', at: 2 }]
    expect(findDuplicate(rows, 'Boulangerie Paul')?.at).toBe(2)
    expect(findDuplicate(rows, 'Pharmacy')).toBeNull()
    expect(findDuplicate([{ note: '' }], '  ')).not.toBeNull()
    expect(findDuplicate([], 'x')).toBeNull()
  })
})

describe('the # form of the link', () => {
  it('reads the same values from #add=1&… as from ?add=1&…', () => {
    expect(readQuickAdd('#add=1&amount=12,50&note=Boulangerie%20Paul')).toEqual({ amount: '12.50', note: 'Boulangerie Paul', problem: null })
    expect(readQuickAdd('#add=1&amount=1,000')?.problem).toContain('Type 1000 or 1.00')
  })
  it('picks the # part when it holds a quick-add, else the ? part', () => {
    expect(quickAddAddress({ search: '', hash: '#add=1&amount=5' })).toBe('#add=1&amount=5')
    expect(quickAddAddress({ search: '?add=1&amount=5', hash: '' })).toBe('?add=1&amount=5')
    expect(quickAddAddress({ search: '?month=2026-12', hash: '#other' })).toBe('?month=2026-12')
    expect(readQuickAdd(quickAddAddress({ search: '?month=2026-12', hash: '' }))).toBeNull()
  })
})
