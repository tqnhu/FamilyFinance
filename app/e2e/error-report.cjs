// A screen that breaks shows a calm message with the navigation still there, and is reported to Sentry without personal data.
// Needs the dev server started with VITE_SENTRY_DSN set (run-all.sh does this); Sentry itself is stubbed here.
const { chromium } = require('playwright')
const SB = 'https://jqvdmqnipozgmhecooil.supabase.co', REF = 'jqvdmqnipozgmhecooil'
const results = []; let failed = false
const ok = (c, m) => { results.push((c ? 'PASS' : 'FAIL') + ': ' + m); if (!c) failed = true }
const now = new Date(), day = new Date(now.getFullYear(), now.getMonth(), 1).toLocaleDateString('sv')
const P = { user_id: 'p1', family_id: 'f1', display_name: 'Mum', role: 'parent', username: 'mum' }
const cats = [{ id: 'g', name: 'Groceries', emoji: '🛒', budget_cents: 100000, archived: false }]
const good = [{ id: 'e1', family_id: 'f1', member_id: 'p1', category_id: 'g', amount_cents: 5400, note: 'Lidl secret note', spent_on: day, bill_id: null, monthly_fee: false, tag_id: null }]
const bad = [{ ...good[0], id: 'e2', note: { oops: 1 } }] // a note the list cannot draw as text

async function open(st) {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 900 } })
  const page = await ctx.newPage(), sent = []
  const sess = { access_token: 'x.y.z', refresh_token: 'r', token_type: 'bearer', expires_in: 36000, expires_at: Math.floor(Date.now() / 1000) + 36000, user: { id: 'p1', email: 'mum@example.com', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2020-01-01' } }
  await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [`sb-${REF}-auth-token`, JSON.stringify(sess)])
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
  await page.route(/ingest\.sentry\.io/, route => { const r = route.request(); if (r.method() === 'POST') sent.push(r.postData() || ''); return route.fulfill({ status: r.method() === 'OPTIONS' ? 204 : 200, headers: cors, body: '{}' }) })
  await page.route(SB + '/**', route => {
    const rq = route.request(), u = new URL(rq.url()), p = u.pathname
    const json = x => route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(x) })
    if (rq.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    if (p.startsWith('/rest/v1/rpc/')) return json(p.endsWith('settle_allowance') ? 0 : [])
    if (!p.startsWith('/rest/v1/') || rq.method() !== 'GET') return json(rq.method() === 'GET' ? {} : [])
    const tb = p.split('/').pop(), single = (rq.headers()['accept'] || '').includes('vnd.pgrst.object')
    const map = { expenses: st.expenses, categories: cats, members: [P], families: [{ id: 'f1', name: st.familyName, ai_help: false }], bills: [], bill_payments: [], tags: [], goals: [], goal_contributions: [] }
    let rows = map[tb] || []; const uid = u.searchParams.get('user_id'); if (tb === 'members' && uid) rows = rows.filter(r => 'eq.' + r.user_id === uid)
    return json(single ? (rows[0] ?? null) : rows)
  })
  await page.goto('http://localhost:5173/'); await page.waitForTimeout(1500)
  return { b, page, sent, st }
}
const decode = s => s.join('\n')

;(async () => {
  /* ===== One screen breaks ===== */
  let s = await open({ expenses: bad, familyName: 'The Smiths' }), pg = s.page
  ok(await pg.locator('.errfb h1').innerText() === 'This screen hit a problem', 'a screen that cannot be drawn shows a calm message, not a blank page')
  ok(await pg.locator('.errfb[role=alert]').count() === 1, 'it is announced to screen readers (role alert)')
  ok(await pg.locator('nav.tabs').isVisible() && await pg.locator('header.topbar').isVisible(), 'the tab bar and header stay, so the family can leave')
  ok((await pg.locator('.errfb').innerText()).includes('What you saved is still there'), 'it says saved data is still there')
  const ref = (await pg.locator('.errfb details code').textContent() || '').match(/Reference ([0-9a-f]{6}) · Home/)
  ok(!!ref, 'the details hold a six-character reference and the screen name: ' + (await pg.locator('.errfb details code').textContent()))
  ok(await pg.locator('.errfb button.primary').innerText() === 'Try again' && await pg.getByRole('button', { name: 'Go to Home' }).count() === 1, 'there are two buttons: Try again and Go to Home')
  const box = await pg.locator('.errfb button.primary').boundingBox(); ok(box.height >= 44, 'the buttons are large enough to tap (' + box.height + 'px)')
  await pg.waitForTimeout(800)
  const body = decode(s.sent)
  ok(s.sent.length >= 1, 'the error was sent to Sentry (' + s.sent.length + ' request)')
  ok(/"screen":"Home"/.test(body) || /screen.{0,6}Home/.test(body), 'the report names the screen')
  ok(ref && body.includes(ref[1]), 'and carries the same reference the family sees')
  ok(!/Lidl|secret note|mum@example|5400|54\.00|The Smiths/.test(body), 'nothing personal is in what was sent (note, amount, email, family name)')
  ok(!/"breadcrumbs"|"user":/.test(body), 'no breadcrumbs and no user in the report')
  // Try again with healthy data brings the screen back
  s.st.expenses = good; await pg.getByRole('button', { name: 'Try again' }).click(); await pg.waitForTimeout(1200)
  ok(await pg.locator('.errfb').count() === 0 && (await pg.locator('main').innerText()).includes('Lidl secret note'), 'Try again draws the screen again once the data is fine')
  // Leaving a broken screen by the tab bar clears the message
  s.st.expenses = bad; await pg.reload(); await pg.waitForTimeout(1200)
  ok(await pg.locator('.errfb').count() === 1, 'a reload with the bad row breaks the screen again')
  await pg.locator('nav.tabs a', { hasText: 'Goals' }).click(); await pg.waitForTimeout(800)
  ok(await pg.locator('.errfb').count() === 0 && pg.url().endsWith('/goals'), 'tapping another tab leaves the broken screen and shows that one')
  await s.b.close()


  /* ===== The whole app breaks ===== */
  s = await open({ expenses: good, familyName: { not: 'text' } }); pg = s.page // the header cannot draw an object, which is outside the screen boundary
  ok(await pg.locator('.errfb-app h1').innerText() === 'We could not open the app', 'when even the frame breaks, the last-resort screen shows')
  ok(await pg.locator('nav.tabs').count() === 0, 'it has no navigation')
  ok(await pg.getByRole('button', { name: 'Reload the app' }).count() === 1 && /Reference [0-9a-f]{6}/.test(await pg.locator('.errfb-app code').innerText()), 'it offers Reload the app and shows a reference')
  await pg.waitForTimeout(600)
  ok(s.sent.length >= 1, 'this one is reported too')
  await s.b.close()

  console.log(results.join('\n')); console.log(`\n${results.filter(r => r.startsWith('PASS')).length} passed, ${results.filter(r => r.startsWith('FAIL')).length} failed`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.log(results.join('\n')); console.error('CRASH', e); process.exit(1) })
