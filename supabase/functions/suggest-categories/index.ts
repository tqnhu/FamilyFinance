// Edge function: suggest-categories. Reads unsure bank rows and proposes a category for each. It never saves anything.
// Needs the secret GEMINI_API_KEY (Supabase dashboard, Edge Functions, Secrets). SUPABASE_URL and SUPABASE_ANON_KEY are provided.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { SYSTEM, SCHEMA, buildUser, readRequest, sanitize } from './logic.ts'

const MODEL = Deno.env.get('GEMINI_MODEL') || 'gemini-2.5-flash'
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

  const key = Deno.env.get('GEMINI_API_KEY')
  if (!key) return reply(503, { error: 'not_configured', message: 'AI help is not set up yet: the API key has not been added.' })

  // The database decides: parents only, switched on for the family, and the daily limits. Nothing is counted yet:
  // the use is counted (ai_use) only after the AI has answered, so a wrong key or an outage does not use up the day.
  const { data: use, error: useErr } = await db.rpc('ai_check', { n: input.rows.length })
  if (useErr) return reply(403, { error: 'forbidden', message: 'Only parents can use AI help.' })
  if (use === 'off') return reply(403, { error: 'off', message: 'AI help is switched off for this family.' })
  if (use === 'limit') return reply(429, { error: 'limit', message: 'The daily AI limit has been reached. Try again tomorrow.' })
  if (use !== 'ok') return reply(400, { error: 'invalid', message: 'That request was not accepted.' })

  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(MODEL)}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM }] },
        contents: [{ role: 'user', parts: [{ text: buildUser(input.rows, input.cats) }] }],
        generationConfig: { responseMimeType: 'application/json', responseSchema: SCHEMA, temperature: 0.1, maxOutputTokens: 8000, thinkingConfig: { thinkingBudget: 0 } },
      }),
      signal: AbortSignal.timeout(45000),
    })
    if (!r.ok) {
      console.error('gemini', r.status, (await r.text().catch(() => '')).slice(0, 400)) // visible in the function logs; never sent to the browser
      return reply(502, { error: 'ai_failed', message: 'The AI service did not answer. Try again in a moment.' })
    }
    const out = await r.json()
    const cand = out.candidates?.[0]
    const text = (cand?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? '').join('')
    let parsed: unknown = null
    try { parsed = JSON.parse(text) } catch { /* handled below */ }
    // A blocked, cut-off or unreadable answer is a failure the person can retry, never a quiet "nothing could be placed".
    if (!parsed || cand?.finishReason === 'MAX_TOKENS') {
      console.error('gemini unusable answer', cand?.finishReason ?? 'no candidate', out.promptFeedback?.blockReason ?? '', 'chars', text.length) // no content in the logs
      return reply(502, { error: 'ai_failed', message: 'The AI service did not answer. Try again in a moment.' })
    }
    await db.rpc('ai_use', { n: input.rows.length }) // count it now that it worked
    return reply(200, { suggestions: sanitize(parsed, input.rows, input.cats) })
  } catch (e) {
    console.error('gemini fetch failed', String(e))
    return reply(504, { error: 'ai_failed', message: 'The AI service took too long. Try again in a moment.' })
  }
})
