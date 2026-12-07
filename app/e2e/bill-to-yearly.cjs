const { chromium } = require('playwright')
const S = process.argv[2]
const SB = 'https://jqvdmqnipozgmhecooil.supabase.co', REF = 'jqvdmqnipozgmhecooil', ORIGIN = 'http://localhost:5173'
const installDialogs = require('./lib/dialogs.cjs')
const results = []; let failed = false
const ok = (c, m) => { results.push((c ? 'PASS' : 'FAIL') + ': ' + m); if (!c) failed = true }
const DAY = 86400000, now = new Date()
const daysFromNow = n => new Date(now.getTime() + n * DAY)
const defaults = () => [['Groceries', 40000], ['Eating out', 10000], ['Transport', 10000], ['Home & bills', 0], ['Health', 0], ['Fun', 8000], ['Kids', 5000], ['Other', 0]].map(([name, b], i) => ({ id: 'c' + i, name, emoji: '🛒', budget_cents: b, archived: false }))
const PARENT = { user_id: 'u1', family_id: 'f1', display_name: 'Alex', role: 'parent', username: 'alex', created_at: '2026-01-01T00:00:00Z' }
const PARTNER = { user_id: 'u2', family_id: 'f1', display_name: 'Bo', role: 'parent', username: 'bo', created_at: '2026-01-02T00:00:00Z' }
const KID = { user_id: 'u3', family_id: 'f1', display_name: 'Mia', role: 'child', username: 'mia', created_at: '2026-01-03T00:00:00Z' }
const bill = (id, days, o = {}) => { const d = daysFromNow(days); return { id, name: 'Bill ' + id, category_id: null, amount_cents: 5000, times_per_year: 1, due_month: d.getMonth() + 1, due_day: d.getDate(), archived: false, created_at: o.created_at || new Date(new Date(Date.now() - 40 * 86400000).getFullYear(), new Date(Date.now() - 40 * 86400000).getMonth(), 1).toISOString(), ...o } }
const req = (id, status, o = {}) => ({ id, child_id: 'u3', jar: 'spend', item: 'Toy ' + id, amount_cents: 500, status, decision_note: '', created_at: daysFromNow(-5).toISOString(), decided_at: null, ...o })

async function open(path, o = {}) {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 1200 } })
  const log = [], errors = []; const page = await ctx.newPage()
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/status of [45]\d\d|Failed to load resource/.test(m.text())) errors.push(m.text()) })
  await installDialogs(page)
  const st = { me: o.asKid ? 'u3' : 'u1', people: [PARENT], cats: defaults(), expenseCount: 0, allowanceCount: 0, bills: [], requests: [], ...o }
  const b64 = x => Buffer.from(JSON.stringify(x)).toString('base64url')
  const jwt = `${b64({ alg: 'HS256' })}.${b64({ sub: st.me, aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`
  const sess = { access_token: jwt, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: st.me, aud: 'authenticated', email: 'a@b.c', app_metadata: {}, user_metadata: {}, created_at: now.toISOString() } }
  await ctx.addInitScript(([k, v]) => { try { if (!sessionStorage.getItem('ff-test-init')) { sessionStorage.setItem('ff-test-init', '1'); localStorage.setItem(k, v) } } catch {} }, [`sb-${REF}-auth-token`, JSON.stringify(sess)])
  if (o.standalone) await ctx.addInitScript(() => { const mm = window.matchMedia.bind(window); window.matchMedia = q => (q.includes('standalone') ? { matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} } : mm(q)) })
  await page.route(SB + '/**', async route => {
    const rq = route.request(), u = new URL(rq.url()), p = u.pathname, m = rq.method()
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'content-range' }
    const json = (x, s = 200) => route.fulfill({ status: s, contentType: 'application/json', headers: cors, body: JSON.stringify(x) })
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    const sp = u.searchParams, q = decodeURIComponent(u.search)
    if (p.startsWith('/auth/v1/')) return json({})
    if (p.startsWith('/rest/v1/rpc/')) {
      const n = p.split('/').pop(), body = rq.postData() ? JSON.parse(rq.postData()) : {}; log.push({ k: 'rpc', n, body })
      if (n === 'mark_bill_paid') { st.payments = st.payments || []; st.payments.push({ id: 'pay' + st.payments.length, bill_id: body.bill, due_on: body.due, expense_id: 'e' + st.payments.length, expenses: { amount_cents: body.cents, spent_on: body.paid } }); return json('exp-1') }
      if (n === 'decide_purchase') { const r = st.requests.find(x => x.id === body.req); if (r) { r.status = body.approve ? 'approved' : 'declined'; r.decided_at = new Date().toISOString() } return json(null) }
      return json(n === 'settle_allowance' ? 0 : n === 'child_stats' ? { streak: 0, best_streak: 0, badges: [] } : [])
    }
    if (!p.startsWith('/rest/v1/')) return json({})
    const tb = p.split('/').pop(); const single = (rq.headers()['accept'] || '').includes('vnd.pgrst.object')
    if (m === 'HEAD') {
      log.push({ k: 'HEAD', tb, q })
      let n = 0
      if (tb === 'expenses') n = st.expenseCount
      else if (tb === 'allowances') n = q.includes('weekly_cents=gt.0') ? st.allowanceCount : st.allowanceCount
      else if (tb === 'bills') n = st.bills.length
      else if (tb === 'purchase_requests') n = st.requests.filter(r => !q.includes('status=eq.pending') || r.status === 'pending').length
      return route.fulfill({ status: 200, headers: { ...cors, 'content-range': `*/${n}` }, body: '' })
    }
    if (m === 'POST') { log.push({ k: 'POST', tb }); if (tb === 'expenses') st.expenseCount++; return route.fulfill({ status: 201, headers: cors, body: '' }) }
    if (m === 'PATCH' || m === 'DELETE') { log.push({ k: m, tb, q, body: rq.postData() ? JSON.parse(rq.postData()) : null }); return json([{ id: 'ok' }]) }
    log.push({ k: 'GET', tb, q })
    if (tb === 'members') { const uid = sp.get('user_id'); const role = sp.get('role'); let rows = [...st.people]; if (uid) rows = rows.filter(x => 'eq.' + x.user_id === uid); if (role) rows = rows.filter(x => 'eq.' + x.role === role); return json(single ? (rows[0] ?? null) : rows) }
    if (tb === 'families') return json(single ? { id: 'f1', name: 'The Smiths' } : [{ id: 'f1', name: 'The Smiths' }])
    if (tb === 'categories') return json(st.cats)
    if (tb === 'bills') return json(st.bills)
    if (tb === 'bill_payments') { const b = (sp.get('bill_id') || '').replace('eq.', ''); return json((st.payments || []).filter(x => !b || x.bill_id === b)) }
    if (tb === 'purchase_requests') {
      let rows = st.requests
      if (q.includes('status=in.(approved,declined)')) { rows = rows.filter(r => r.status === 'approved' || r.status === 'declined'); const gt = (q.match(/decided_at=gt\.([^&]+)/) || [])[1]; if (gt) rows = rows.filter(r => r.decided_at && r.decided_at > gt) }
      return json(rows)
    }
    return json(single ? null : [])
  })
  await page.goto(ORIGIN + path); await page.waitForTimeout(1300)
  return { b, page, log, errors, st }
}
const card = pg => pg.locator('section.start')
const steps = async pg => (await card(pg).locator('.start-item').allInnerTexts()).map(x => x.replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim())
const badge = (pg, tab) => pg.locator(`nav.tabs a:has-text("${tab}") .badge-dot`)
const heads = (s, tb) => s.log.filter(l => l.k === 'HEAD' && l.tb === tb)


const tab = pg => pg.locator('main')
const comingRows = async pg => (await pg.locator('section[aria-labelledby="coming-title"] .row.item.coming').allInnerTexts()).map(x => x.replace(/\n+/g, ' | '))
const cardNames = pg => pg.locator('section.card.bill h2').allInnerTexts()
const urg = (pg, name) => pg.locator(`section.card.bill:has(h2:text-is("${name}"))`).getAttribute('data-urgency')
const set = (days, name, o = {}) => ({ ...bill(name, days), name, ...o })


const pay = (bill, i, cents = 4000) => ({ id: 'p' + bill + i, bill_id: bill, due_on: `2026-0${i + 1}-05`, expense_id: 'x' + bill + i, expenses: { amount_cents: cents, spent_on: `2026-0${i + 1}-05` } })
const mb = (id, name, times, o = {}) => ({ id, name, category_id: null, amount_cents: 4000, times_per_year: times, due_month: 1, due_day: 5, archived: false, created_at: '2026-01-01T00:00:00Z', ...o })
const patches = s => s.log.filter(l => l.k === 'PATCH' && l.tb === 'bills')
const edit = async (pg, name) => { await pg.locator(`.card:has-text("${name}") button:text-is("Edit")`).first().click(); await pg.waitForSelector('h2:text-is("Edit bill")') }
;(async () => {
  /* ===== monthly to yearly, with payments: a warning first ===== */
  let s = await open('/plan?tab=bills', { bills: [mb('b1', 'Internet', 12)], payments: [pay('b1', 0), pay('b1', 1), pay('b1', 2)], people: [PARENT, PARTNER], expenseCount: 3 }), pg = s.page
  await edit(pg, 'Internet')
  await pg.getByLabel('How often').selectOption('1'); await pg.locator('.sheet button.primary:text-is("Save")').click(); await pg.waitForTimeout(500)
  const warn = pg.locator('[role=alertdialog]')
  const wt = await warn.innerText()
  ok(wt.includes('Remove 3 payments?') && wt.includes('€120.00') && wt.includes('cannot be undone') && wt.includes('Home, Review and the yearly overview'), 'changing a monthly bill to yearly warns first, with the number and the total: ' + wt.replace(/\n/g, ' ').slice(0, 160))
  ok(patches(s).length === 0, 'nothing is sent until it is confirmed')
  ok(await pg.locator('.sheet button.primary:text-is("Save")').count() === 0 && await warn.getByRole('button', { name: 'Remove 3 payments and change to yearly' }).count() === 1 && await warn.getByRole('button', { name: 'Keep it monthly' }).count() === 1, 'the Save button is replaced by two clear choices')
  await warn.getByRole('button', { name: 'Keep it monthly' }).click(); await pg.waitForTimeout(300)
  ok(await pg.locator('[role=alertdialog]').count() === 0 && await pg.getByLabel('How often').inputValue() === '12' && patches(s).length === 0, 'Keep it monthly closes the warning, restores Every month, and sends nothing')
  await pg.getByLabel('How often').selectOption('1'); await pg.locator('.sheet button.primary:text-is("Save")').click(); await pg.waitForTimeout(400)
  await pg.getByLabel('How often').selectOption('12'); await pg.waitForTimeout(200)
  ok(await pg.locator('[role=alertdialog]').count() === 0 && await pg.locator('.sheet button.primary:text-is("Save")').count() === 1, 'choosing another frequency while the warning is open closes it')
  await pg.getByLabel('How often').selectOption('1'); await pg.locator('.sheet button.primary:text-is("Save")').click(); await pg.waitForTimeout(400)
  await pg.locator('[role=alertdialog]').getByRole('button', { name: /^Remove 3 payments and change/ }).click(); await pg.waitForTimeout(700)
  const p1 = patches(s)
  ok(p1.length === 1 && p1[0].q.includes('id=eq.b1') && p1[0].body.times_per_year === 1, 'once confirmed, the bill is updated to yearly (the database removes the payments): ' + JSON.stringify(p1.map(x => x.body)))
  ok(await pg.locator('h2:text-is("Edit bill")').count() === 0, 'and the sheet closes')
  ok(s.errors.length === 0, 'no page errors ' + s.errors.join('|'))
  await s.b.close()

  /* ===== one payment: singular wording ===== */
  s = await open('/plan?tab=bills', { bills: [mb('b1', 'Internet', 12)], payments: [pay('b1', 0, 1999)], people: [PARENT, PARTNER], expenseCount: 3 }); pg = s.page
  await edit(pg, 'Internet'); await pg.getByLabel('How often').selectOption('1'); await pg.locator('.sheet button.primary:text-is("Save")').click(); await pg.waitForTimeout(400)
  const one = await pg.locator('[role=alertdialog]').innerText()
  ok(one.includes('Remove 1 payment?') && one.includes('€19.99') && one.includes('It disappears'), 'one payment is worded in the singular: ' + one.replace(/\n/g, ' ').slice(0, 120))
  await s.b.close()

  /* ===== no payments recorded: no warning ===== */
  s = await open('/plan?tab=bills', { bills: [mb('b1', 'Internet', 12)], payments: [], people: [PARENT, PARTNER], expenseCount: 3 }); pg = s.page
  await edit(pg, 'Internet'); await pg.getByLabel('How often').selectOption('1'); await pg.locator('.sheet button.primary:text-is("Save")').click(); await pg.waitForTimeout(600)
  ok(await pg.locator('[role=alertdialog]').count() === 0 && patches(s).length === 1 && patches(s)[0].body.times_per_year === 1, 'with no payments recorded there is nothing to remove, so no warning')
  await s.b.close()

  /* ===== other changes: no warning ===== */
  s = await open('/plan?tab=bills', { bills: [mb('b1', 'Internet', 12), mb('b2', 'Water', 4)], payments: [pay('b1', 0), pay('b2', 0)], people: [PARENT, PARTNER], expenseCount: 3 }); pg = s.page
  await edit(pg, 'Water'); await pg.getByLabel('How often').selectOption('1'); await pg.locator('.sheet button.primary:text-is("Save")').click(); await pg.waitForTimeout(600)
  ok(await pg.locator('[role=alertdialog]').count() === 0 && patches(s).length === 1, 'quarterly to yearly does not warn (its payments stay)')
  await edit(pg, 'Internet'); await pg.getByLabel('How often').selectOption('4'); await pg.locator('.sheet button.primary:text-is("Save")').click(); await pg.waitForTimeout(600)
  ok(await pg.locator('[role=alertdialog]').count() === 0 && patches(s).length === 2, 'monthly to quarterly does not warn either')
  await edit(pg, 'Internet'); await pg.getByLabel('Amount of one payment (€)').fill('45'); await pg.locator('.sheet button.primary:text-is("Save")').click(); await pg.waitForTimeout(600)
  ok(await pg.locator('[role=alertdialog]').count() === 0 && patches(s).length === 3, 'changing only the amount does not warn')
  await s.b.close()

  console.log(results.join('\n')); console.log(`\n${results.filter(r => r.startsWith('PASS')).length} passed, ${results.filter(r => r.startsWith('FAIL')).length} failed`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.log(results.join('\n')); console.error('CRASH', e); process.exit(1) })
