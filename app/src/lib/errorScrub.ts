/**
 * What may leave the browser when something breaks. Pure functions (no Sentry import) so they can be tested.
 * The rule: the kind of error, the screen, the app version and a reference code. Never names, notes, amounts, emails or request bodies.
 */

const SCREENS: Record<string, string> = { '': 'Home', jars: 'Jars', goals: 'Goals', review: 'Review', plan: 'Plan', search: 'Search', settings: 'Settings', budgets: 'Plan' }

/** The name of a screen from its address: only the first part of the path, never an id. */
export function screenName(path: string): string {
  const first = path.split('?')[0].split('#')[0].split('/').filter(Boolean)[0] ?? ''
  return SCREENS[first] ?? 'App'
}

/** A short code a family can read out, and that is also on the report so it can be found. */
export function referenceId(random: () => number = Math.random): string {
  let s = ''
  for (let i = 0; i < 6; i++) s += Math.floor(random() * 16).toString(16)
  return s
}

const EMAIL = /[^\s@<>()"']+@[^\s@<>()"']+\.[^\s@<>()"']+/g
const MAX = 200

/** An error message with anything that looks like an email taken out, and cut short. */
export function cleanMessage(text: string | undefined): string | undefined {
  if (text === undefined) return undefined
  const t = text.replace(EMAIL, '[email]')
  return t.length > MAX ? `${t.slice(0, MAX)}…` : t
}

/** Failures that say nothing about the app: no signal, an extension, the browser's own noise. */
export function isNoise(message: string | undefined): boolean {
  if (!message) return false
  return /Failed to fetch|NetworkError|Load failed|ResizeObserver loop|The operation was aborted|AbortError|Non-Error promise rejection/i.test(message)
}

type Loose = {
  user?: unknown; request?: { url?: string; headers?: unknown; cookies?: unknown; data?: unknown; query_string?: unknown }
  breadcrumbs?: unknown; extra?: unknown; message?: string; server_name?: string
  exception?: { values?: { type?: string; value?: string; stacktrace?: unknown }[] }
  contexts?: Record<string, unknown>; tags?: Record<string, unknown>
}

/** Takes everything personal off a Sentry event before it is sent. */
export function scrubEvent<T extends Loose>(event: T): T {
  const e = event as Loose
  delete e.user
  delete e.extra
  delete e.breadcrumbs
  delete e.server_name
  if (e.request) {
    const url = e.request.url ? e.request.url.split('?')[0].split('#')[0] : undefined
    e.request = url ? { url } : undefined
    if (!e.request) delete e.request
  }
  if (e.message !== undefined) e.message = cleanMessage(e.message)
  for (const v of e.exception?.values ?? []) v.value = cleanMessage(v.value)
  if (e.contexts) { // keep only what says which browser it was
    const keep: Record<string, unknown> = {}
    for (const k of ['browser', 'os', 'device']) if (e.contexts[k]) keep[k] = e.contexts[k]
    e.contexts = keep
  }
  return event
}
