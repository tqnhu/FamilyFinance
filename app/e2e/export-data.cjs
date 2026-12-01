const { chromium } = require('playwright')
const S = process.argv[2]
const SB = 'https://jqvdmqnipozgmhecooil.supabase.co', REF = 'jqvdmqnipozgmhecooil'
const ORIGIN = 'http://localhost:5173'
const results = []; let failed = false
const ok = (c, m) => { results.push((c ? 'PASS' : 'FAIL') + ': ' + m); if (!c) failed = true }
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url')
const jwt = () => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', aud: 'authenticated', role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`
const USER = { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 'alex@example.test', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }
const people = () => [
  { user_id: 'u1', family_id: 'f1', display_name: 'Alex', role: 'parent', username: 'alex', created_at: '2026-02-10T09:00:00Z' },
  { user_id: 'u2', family_id: 'f1', display_name: 'Bo', role: 'parent', username: 'bo', created_at: '2026-02-12T09:00:00Z' },
  { user_id: 'u3', family_id: 'f1', display_name: 'Mia', role: 'child', username: 'mia', created_at: '2026-03-01T09:00:00Z' },
]

async function open(path, o = {}) {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 1100 }, permissions: ['clipboard-read', 'clipboard-write'] })
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: ORIGIN })
  const log = [], errors = [], dialogs = []; const page = await ctx.newPage()
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/status of [45]\d\d|Failed to load resource/.test(m.text())) errors.push(m.text()) })
  page.on('dialog', async d => { dialogs.push({ type: d.type(), msg: d.message() }); if (o.declineConfirm) await d.dismiss(); else await d.accept() })
  const st = { expenses: o.expenses || [], cats: [{ id: 'g', name: 'Groceries', emoji: '🛒', budget_cents: 50000, archived: false }, { id: 'f', name: 'Fun', emoji: '🎮', budget_cents: 5000, archived: true }], tags: [{ id: 't1', name: 'Vietnam trip' }, { id: 't2', name: 'Kitchen' }], bills: [{ id: 'b1', name: 'Car insurance', category_id: 'g', amount_cents: 62000, times_per_year: 1, due_month: 3, due_day: 12, archived: false, created_at: '2026-01-01' }], people: people(), family: { id: 'f1', name: 'The Smiths' }, codes: { parent_code: 'aaaaaaaaaaaa', kid_code: 'bbbbbbbbbbbb' }, me: o.asKid ? 'u3' : 'u1', recoverStatus: 200, putError: false, emailFor: { alex: 'alex@example.test' }, rpcAnswer: {}, ...o }
  if (!o.signedOut && !o.hash) {
    const sess = { access_token: jwt(), refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { ...USER, id: st.me, email: o.asKid ? 'mia@example.test' : USER.email } }
    await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [`sb-${REF}-auth-token`, JSON.stringify(sess)])
  }
  await page.route(SB + '/**', async route => {
    const rq = route.request(), u = new URL(rq.url()), p = u.pathname, m = rq.method()
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    const json = (x, s = 200) => route.fulfill({ status: s, contentType: 'application/json', headers: cors, body: JSON.stringify(x) })
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    if (p.startsWith('/auth/v1/')) {
      const ep = p.replace('/auth/v1/', '')
      if (ep === 'recover') { log.push({ k: 'recover', body: JSON.parse(rq.postData() || '{}'), q: u.search }); return st.recoverStatus === 429 ? json({ code: 429, error_code: 'over_email_send_rate_limit', msg: 'For security purposes, you can only request this after 59 seconds.' }, 429) : st.recoverStatus === 500 ? json({ code: 500, msg: 'boom' }, 500) : json({}) }
      if (ep === 'user' && m === 'GET') return json({ ...USER, id: st.me })
      if (ep === 'user' && m === 'PUT') { log.push({ k: 'updateUser', body: JSON.parse(rq.postData() || '{}') }); return st.putError ? json({ code: 422, error_code: 'same_password', msg: 'New password should be different from the old password.' }, 422) : json({ ...USER, id: st.me }) }
      if (ep === 'logout') { log.push({ k: 'logout', q: u.search }); return route.fulfill({ status: 204, headers: cors }) }
      return json({})
    }
    if (p.startsWith('/rest/v1/rpc/')) {
      const n = p.split('/').pop(), body = rq.postData() ? JSON.parse(rq.postData()) : {}; log.push({ k: 'rpc', n, body })
      const me = st.people.find(x => x.user_id === st.me)
      if (n in st.rpcAnswer) return json(st.rpcAnswer[n])
      if (n === 'email_for_username') return json(st.emailFor[body.u] ?? null)
      if (n === 'set_my_name') { me.display_name = body.n.trim(); return json('ok') }
      if (n === 'set_username') { me.username = body.u.trim().toLowerCase(); return json('ok') }
      if (n === 'rename_family') { st.family.name = body.n.trim(); return json('ok') }
      if (n === 'family_codes') return json([st.codes])
      if (n === 'rotate_invite_codes') { st.codes = { parent_code: 'cccccccccccc', kid_code: 'dddddddddddd' }; return json([st.codes]) }
      return json(n === 'settle_allowance' ? 0 : [])
    }
    if (!p.startsWith('/rest/v1/')) return json({})
    const tb = p.split('/').pop(); const single = (rq.headers()['accept'] || '').includes('vnd.pgrst.object')
    if (tb === 'members') { const uid = u.searchParams.get('user_id'); const rows = uid ? st.people.filter(x => 'eq.' + x.user_id === uid) : (o.asKid ? st.people : st.people); return json(single ? (rows[0] ?? null) : rows) }
    if (tb === 'families') return json(single ? st.family : [st.family])
    if (tb === 'expenses') {
      log.push({ k: 'GET', tb, q: u.search })
      const off = Number(u.searchParams.get('offset') || 0), lim = Number(u.searchParams.get('limit') || 1000)
      const mine = o.asKid ? st.expenses.filter(x => x.member_id === 'u3') : st.expenses
      return json(mine.slice(off, off + lim).map(x => ({ ...x, expense_tags: (x.tag_ids || []).map(tag_id => ({ tag_id })) })))
    }
    if (tb === 'categories') return json(st.cats)
    if (tb === 'tags') return json(st.tags)
    if (tb === 'bills') return json(st.bills)
    return json(single ? null : [])
  })
  await page.goto(ORIGIN + path + (o.hash || '')); await page.waitForTimeout(1200)
  return { b, page, log, errors, dialogs, st }
}
const calls = (s, k) => s.log.filter(l => l.k === k)
const rpcs = (s, n) => s.log.filter(l => l.k === 'rpc' && l.n === n)
const text = pg => pg.locator('main').innerText()


const fs = require('fs')
const ex = (i, o = {}) => ({ id: 'e' + i, member_id: 'u1', category_id: 'g', amount_cents: 1000 + i, note: 'item ' + i, spent_on: '2026-11-' + String(1 + (i % 27)).padStart(2, '0'), created_at: '2026-11-02T10:00:00Z', bill_id: null, monthly_fee: false, annual_fee: false, tag_ids: [], ...o })
async function grab(pg, label) {
  const [d] = await Promise.all([pg.waitForEvent('download'), pg.getByRole('button', { name: label }).click()])
  const path = await d.path(); return { name: d.suggestedFilename(), text: fs.readFileSync(path, 'utf8') }
}
;(async () => {
  /* ===== a parent ===== */
  let s = await open('/settings', { expenses: [ex(1, { note: '=HYPERLINK("x")', tag_ids: ['t1', 't2'] }), ex(2, { note: 'Lidl, "big" shop', amount_cents: 12345 }), ex(3, { member_id: 'u3', annual_fee: true, note: 'club' })] }); let pg = s.page
  ok(await pg.locator('h2:text-is("Your data")').count() === 1 && await pg.getByRole('button', { name: 'Download categories and budgets' }).count() === 1 && await pg.getByRole('button', { name: 'Download bills' }).count() === 1, 'a parent sees three downloads: expenses, categories and budgets, bills')
  const e = await grab(pg, 'Download expenses')
  ok(/^familyfinance-expenses-\d{4}-\d\d-\d\d\.csv$/.test(e.name), 'the file is named with the date: ' + e.name)
  const lines = e.text.replace(/^﻿/, '').trim().split('\r\n')
  ok(e.text.startsWith('﻿') && lines[0] === 'date,amount_eur,category,subcategory,note,tags,spent_by,kind,has_receipt,added_on,edited_on', 'it starts with a byte-order mark and the header row: ' + lines[0])
  ok(lines.length === 4, 'one line per expense, all three: ' + lines.length)
  ok(lines[1].includes("'=HYPERLINK") && !lines[1].includes(',=HYPERLINK') && lines[1].includes('Vietnam trip; Kitchen'), 'a note that looks like a formula is made harmless, and the tags are named: ' + lines[1])
  ok(lines[2].includes('123.45') && lines[2].includes('"Lidl, ""big"" shop"'), 'amounts are in euros with two decimals and awkward text is quoted: ' + lines[2])
  ok(lines[3].includes('Mia') && lines[3].includes('annual fee') && lines[3].includes('Groceries'), 'it says who spent it, what kind, and the category name: ' + lines[3])
  ok((await pg.locator('[role=status]').innerText()).includes('Downloaded 3 rows'), 'the page says how many rows: ' + await pg.locator('[role=status]').innerText())
  const c = await grab(pg, 'Download categories and budgets')
  ok(c.text.includes('category,subcategory,monthly_budget_eur,archived') && c.text.includes('Groceries,,500.00,no') && c.text.includes('Fun,,50.00,yes'), 'categories with budgets and archived: ' + JSON.stringify(c.text))
  const b = await grab(pg, 'Download bills')
  ok(b.text.includes('Car insurance,620.00,Once a year,Mar,12,620.00,no'), 'bills with how often and the yearly cost: ' + JSON.stringify(b.text))
  ok(s.errors.length === 0, 'no page errors: ' + s.errors.join(' | '))
  await s.b.close()

  /* ===== a long history is fetched in pages ===== */
  s = await open('/settings', { expenses: Array.from({ length: 2300 }, (_, i) => ex(i)) }); pg = s.page
  const big = await grab(pg, 'Download expenses')
  const gets = s.log.filter(l => l.k === 'GET' && l.tb === 'expenses')
  ok(big.text.trim().split('\r\n').length === 2301 && gets.length === 3, '2,300 expenses come as 3 requests of at most 1,000 and all of them are in the file: ' + gets.length + ' requests, ' + (big.text.trim().split('\r\n').length - 1) + ' rows')
  await s.b.close()

  /* ===== a child: only their own expenses, no family downloads ===== */
  s = await open('/settings', { asKid: true, expenses: [ex(1), ex(2, { member_id: 'u3', note: 'my sweets' })] }); pg = s.page
  ok(await pg.getByRole('button', { name: 'Download expenses' }).count() === 1 && await pg.getByRole('button', { name: 'Download bills' }).count() === 0 && await pg.getByRole('button', { name: 'Download categories and budgets' }).count() === 0, 'a child sees only the expenses download')
  const k = await grab(pg, 'Download expenses')
  ok(k.text.includes('my sweets') && !k.text.includes('item 1'), 'and it holds only their own expenses')
  await s.b.close()

  /* ===== an error is shown ===== */
  s = await open('/settings', { expenses: [ex(1)] }); pg = s.page
  await pg.route('**/rest/v1/expenses*', r => r.fulfill({ status: 500, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ message: 'database is down' }) }))
  await pg.getByRole('button', { name: 'Download expenses' }).click(); await pg.waitForTimeout(800)
  ok((await pg.locator('[role=alert]').innerText()).includes('database is down'), 'a failed download says why: ' + await pg.locator('[role=alert]').innerText())
  await s.b.close()

  console.log(results.join('\n')); console.log(`\n${results.filter(r => r.startsWith('PASS')).length} passed, ${results.filter(r => r.startsWith('FAIL')).length} failed`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.log(results.join('\n')); console.error('CRASH', e); process.exit(1) })
