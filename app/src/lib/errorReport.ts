import * as Sentry from '@sentry/browser'
import { cleanMessage, isNoise, referenceId, scrubEvent } from './errorScrub'

const dsn = import.meta.env.VITE_SENTRY_DSN as string | undefined
let started = false

/** Starts error reporting once, only when a Sentry address is set (a build without one reports nothing). */
export function startErrorReporting() {
  if (started || !dsn) return
  started = true
  Sentry.init({
    dsn,
    release: __APP_VERSION__,
    environment: import.meta.env.MODE,
    tracesSampleRate: 0,
    maxBreadcrumbs: 0,
    integrations: defaults => defaults.filter(i => i.name !== 'Breadcrumbs' && i.name !== 'BrowserSession'), // no trail of what was clicked, no session pings,
    beforeSend(event) {
      const first = event.exception?.values?.[0]?.value ?? event.message
      if (isNoise(first)) return null
      return scrubEvent(event)
    },
  })
}

/** Reports an error that a screen's boundary caught. Returns the reference code shown to the family. */
export function reportError(error: unknown, screen: string): string {
  const reference = referenceId()
  console.error(error)
  if (!dsn) return reference
  Sentry.withScope(scope => {
    scope.setTag('screen', screen)
    scope.setTag('reference', reference)
    const err = error instanceof Error ? error : new Error(cleanMessage(String(error)))
    Sentry.captureException(err)
  })
  return reference
}
