// Edge function: sentry-errors. Once a week, asks Sentry how many errors the app reported in each of the last full weeks and
// how many new problems (issues) appeared, and stores just those two numbers per week in the private ops.sentry_weekly table.
// No error text, user, URL or stack trace is read into the database.
//
// Secrets to add in the Supabase dashboard (Edge Functions, Secrets). SUPABASE_DB_URL is provided.
//   SENTRY_AUTH_TOKEN  a Sentry auth token with the read scopes org:read, project:read and event:read (nothing that writes)
//   SENTRY_ORG         the organization slug
//   SENTRY_PROJECT     the project slug
//   SENTRY_SYNC_SECRET a long random string; the caller sends it in the x-sync-secret header
//   SENTRY_API_BASE    optional, default https://sentry.io (use https://de.sentry.io or https://us.sentry.io for a regional account)
// Deploy with verify_jwt off: this function checks its own secret instead of a user's sign-in.
import postgres from 'npm:postgres@3'
import { acceptedSeries, buildWeeks, lastFullWeeks, sameSecret } from './logic.ts'

const WEEKS = 8
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

Deno.serve(async req => {
  if (req.method !== 'POST') return reply(405, { error: 'method' })
  if (!sameSecret(req.headers.get('x-sync-secret') ?? '', Deno.env.get('SENTRY_SYNC_SECRET') ?? '')) return reply(401, { error: 'unauthorized' })

  const token = Deno.env.get('SENTRY_AUTH_TOKEN'), org = Deno.env.get('SENTRY_ORG'), project = Deno.env.get('SENTRY_PROJECT')
  const dbUrl = Deno.env.get('SUPABASE_DB_URL')
  if (!token || !org || !project || !dbUrl) return reply(503, { error: 'not_configured' })
  const base = (Deno.env.get('SENTRY_API_BASE') || 'https://sentry.io').replace(/\/$/, '')
  const api = async (path: string) => {
    const r = await fetch(base + '/api/0/' + path, { headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(30000) })
    if (!r.ok) { console.error('sentry', path.split('?')[0], r.status); throw new Error('sentry ' + r.status) } // status only, never the body
    return r.json()
  }

  try {
    const today = new Date().toISOString().slice(0, 10)
    const weeks = lastFullWeeks(today, WEEKS)
    const days = WEEKS * 7 + 7 // the full weeks plus the running one
    const proj = await api(`projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/`)
    const stats = await api(`organizations/${encodeURIComponent(org)}/stats_v2/?field=sum(quantity)&category=error&groupBy=outcome&interval=1d&statsPeriod=${days}d&project=${encodeURIComponent(String(proj.id))}`)
    const series = acceptedSeries(stats)
    if (!series) return reply(502, { error: 'unexpected_answer' })
    const issues = await api(`projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/issues/?query=${encodeURIComponent(`firstSeen:-${days}d`)}&sort=new&limit=100&statsPeriod=`)
    const firstSeen = (Array.isArray(issues) ? issues : []).map((i: { firstSeen?: string }) => i.firstSeen ?? '').filter(Boolean)
    const rows = buildWeeks(weeks, series, firstSeen)

    const sql = postgres(dbUrl, { max: 1, prepare: false })
    try {
      for (const r of rows) await sql`select ops.record_sentry_week(${r.week}::date, ${r.errors}, ${r.new_issues})`
    } finally { await sql.end({ timeout: 5 }) }
    return reply(200, { weeks: rows.length, latest: rows[rows.length - 1] })
  } catch (e) {
    console.error('sentry-errors failed', String(e).slice(0, 200))
    return reply(502, { error: 'failed' })
  }
})
