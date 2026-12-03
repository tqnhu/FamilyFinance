import { describe, expect, it } from 'vitest'
import { emptyQuery, filterBySearch, matchesQuery, parseQuery } from './search'

const x = (note: string | null, amount_cents: number) => ({ note, amount_cents })

describe('search by note or amount', () => {
  it('matches the note in any case and ignores accents', () => {
    expect(matchesQuery(x('Café Zürich', 450), parseQuery('cafe'))).toBe(true)
    expect(matchesQuery(x('LIDL Dublin', 450), parseQuery('lidl'))).toBe(true)
    expect(matchesQuery(x('Aldi', 450), parseQuery('lidl'))).toBe(false)
  })
  it('needs every word', () => {
    expect(matchesQuery(x('Lidl Dublin', 450), parseQuery('lidl dublin'))).toBe(true)
    expect(matchesQuery(x('Lidl Cork', 450), parseQuery('lidl dublin'))).toBe(false)
  })
  it('a plain number is an exact amount, comma or dot', () => {
    expect(matchesQuery(x('Shop', 1250), parseQuery('12.50'))).toBe(true)
    expect(matchesQuery(x('Shop', 1250), parseQuery('12,5'))).toBe(true)
    expect(matchesQuery(x('Shop', 1251), parseQuery('12.50'))).toBe(false)
  })
  it('a number can also be text in the note', () => {
    expect(matchesQuery(x('Lidl 2024 card', 999), parseQuery('2024'))).toBe(true)
  })
  it('> and < are strict, a range includes both ends', () => {
    expect(matchesQuery(x('', 2000), parseQuery('>20'))).toBe(false)
    expect(matchesQuery(x('', 2001), parseQuery('>20'))).toBe(true)
    expect(matchesQuery(x('', 500), parseQuery('<5'))).toBe(false)
    expect(matchesQuery(x('', 499), parseQuery('<5'))).toBe(true)
    expect(matchesQuery(x('', 1000), parseQuery('10-50'))).toBe(true)
    expect(matchesQuery(x('', 5000), parseQuery('50-10'))).toBe(true)
    expect(matchesQuery(x('', 5001), parseQuery('10-50'))).toBe(false)
  })
  it('words and amounts combine', () => {
    expect(filterBySearch([x('Lidl', 3000), x('Lidl', 500), x('Aldi', 3000)], 'lidl >20')).toEqual([x('Lidl', 3000)])
  })
  it('an empty box filters nothing, and a missing note is handled', () => {
    const rows = [x(null, 100), x('a', 200)]
    expect(filterBySearch(rows, '   ')).toBe(rows)
    expect(emptyQuery(parseQuery(''))).toBe(true)
    expect(matchesQuery(x(null, 100), parseQuery('lidl'))).toBe(false)
  })
})
