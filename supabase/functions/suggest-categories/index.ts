// Edge function: suggest-categories. Reads unsure bank rows and proposes a category for each. It never saves anything.
// Needs the secret ANTHROPIC_API_KEY (Supabase dashboard, Edge Functions, Secrets). SUPABASE_URL and SUPABASE_ANON_KEY are provided.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { SYSTEM, TOOL, buildUser, readRequest, sanitize } from './logic.ts'

const MODEL = 'claude-haiku-5-5'
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  if (req.method !== 'POST') return reply(405, { error: 'method', message: 'Use POST.' })

  const auth = req.headers.get('Authorization') ?? ''
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } })
  const { data: who } = await db.auth.getUser(auth.replace(/^Bearer /i, ''))
  if (!who?.user) return reply(401, { error: 'signin', message: 'Please sign in again.' })

  let body: unknown
  try { body = await req.json() } catch { return reply(400, { error: 'invalid', message: 'The request was not JSON.' }) }
  const input = readRequest(body)
  if ('error' in input) return reply(400, { error: 'invalid', message: input.error })

  const key = Deno.env.get('ANTHROPIC_API_KEY')
  if (!key) return reply(503, { error: 'not_configured', message: 'AI help is not set up yet: the API key has not been added.' })

  // The database decides: parents only, switched on for the family, and the daily limits. It counts this use.
  const { data: use, error: useErr } = await db.rpc('ai_use', { n: input.rows.length })
  if (useErr) return reply(403, { error: 'forbidden', message: 'Only parents can use AI help.' })
  if (use === 'off') return reply(403, { error: 'off', message: 'AI help is switched off for this family.' })
  if (use === 'limit') return reply(429, { error: 'limit', message: 'The daily AI limit has been reached. Try again tomorrow.' })
  if (use !== 'ok') return reply(400, { error: 'invalid', message: 'That request was not accepted.' })

  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: MODEL, max_tokens: 4000, system: SYSTEM,
        tools: [TOOL], tool_choice: { type: 'tool', name: TOOL.name },
        messages: [{ role: 'user', content: buildUser(input.rows, input.cats) }],
      }),
      signal: AbortSignal.timeout(45000),
    })
    if (!r.ok) {
      console.error('anthropic', r.status, (await r.text().catch(() => '')).slice(0, 400)) // visible in the function logs; never sent to the browser
      return reply(502, { error: 'ai_failed', message: 'The AI service did not answer. Try again in a moment.' })
    }
    const out = await r.json()
    const tool = (out.content ?? []).find((c: { type: string }) => c.type === 'tool_use')
    return reply(200, { suggestions: sanitize(tool?.input, input.rows, input.cats) })
  } catch (e) {
    console.error('anthropic fetch failed', String(e))
    return reply(504, { error: 'ai_failed', message: 'The AI service took too long. Try again in a moment.' })
  }
})
