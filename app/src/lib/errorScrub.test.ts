import { describe, expect, it } from 'vitest'
import { cleanMessage, isNoise, referenceId, screenName, scrubEvent } from './errorScrub'

describe('screenName', () => {
  it('names the screen from the first part of the path only', () => {
    expect(screenName('/')).toBe('Home')
    expect(screenName('/review')).toBe('Review')
    expect(screenName('/plan?tab=year')).toBe('Plan')
    expect(screenName('/budgets')).toBe('Plan')
    expect(screenName('/category/3f2a-secret-id')).toBe('App')
  })
})

describe('referenceId', () => {
  it('is six hex characters', () => { expect(referenceId()).toMatch(/^[0-9a-f]{6}$/) })
  it('follows the random source', () => { expect(referenceId(() => 0)).toBe('000000'); expect(referenceId(() => 0.999)).toBe('ffffff') })
})

describe('cleanMessage', () => {
  it('takes emails out and cuts long text', () => {
    expect(cleanMessage('no user mia@example.com found')).toBe('no user [email] found')
    expect(cleanMessage('x'.repeat(300))!.length).toBe(201)
    expect(cleanMessage(undefined)).toBeUndefined()
  })
})

describe('isNoise', () => {
  it('ignores a lost connection and browser noise, not real errors', () => {
    expect(isNoise('TypeError: Failed to fetch')).toBe(true)
    expect(isNoise('ResizeObserver loop completed with undelivered notifications')).toBe(true)
    expect(isNoise("Cannot read properties of undefined (reading 'map')")).toBe(false)
    expect(isNoise(undefined)).toBe(false)
  })
})

describe('scrubEvent', () => {
  const event = () => ({
    user: { id: 'u1', email: 'mum@example.com', username: 'mum' },
    request: { url: 'https://app.example/review?month=2026-12#top', headers: { Cookie: 'x' }, cookies: { a: '1' }, data: { note: 'Lidl €54.00' }, query_string: 'q=lidl' },
    breadcrumbs: [{ message: 'fetch /expenses?note=Lidl' }],
    extra: { amount: 5400 },
    server_name: 'host',
    message: 'failed for mum@example.com',
    exception: { values: [{ type: 'TypeError', value: 'bad value for mum@example.com', stacktrace: { frames: [] } }] },
    contexts: { browser: { name: 'Chrome' }, os: { name: 'Android' }, culture: { locale: 'en-IE', timezone: 'Europe/Dublin' }, app: { app_name: 'x' } },
    tags: { screen: 'Review', reference: 'abc123' },
  })
  it('removes the person, the request body, breadcrumbs and extras', () => {
    const out = scrubEvent(event()) as Record<string, unknown>
    for (const k of ['user', 'breadcrumbs', 'extra', 'server_name']) expect(out[k]).toBeUndefined()
    expect(out.request).toEqual({ url: 'https://app.example/review' })
  })
  it('keeps what helps fix it: the error, its stack, the screen tag, the browser', () => {
    const out = scrubEvent(event())
    expect(out.exception!.values![0].type).toBe('TypeError')
    expect(out.exception!.values![0].stacktrace).toBeTruthy()
    expect(out.tags).toEqual({ screen: 'Review', reference: 'abc123' })
    expect(Object.keys(out.contexts!)).toEqual(['browser', 'os'])
  })
  it('leaves no email anywhere in what is sent', () => {
    expect(JSON.stringify(scrubEvent(event()))).not.toMatch(/example\.com|Lidl|5400|mum@/)
  })
})
