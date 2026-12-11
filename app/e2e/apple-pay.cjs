const { chromium } = require('playwright')
const SB = 'https://jqvdmqnipozgmhecooil.supabase.co', REF = 'jqvdmqnipozgmhecooil'
const now = new Date(), todayIso = now.toLocaleDateString('sv')
const P = { user_id: 'p1', family_id: 'f1', display_name: 'Mum', role: 'parent', username: 'mum' }
const cats = [
  { id: 'a', name: 'Eating out', emoji: '🍕', budget_cents: 10000, archived: false },
  { id: 'b', name: 'Groceries', emoji: '🛒', budget_cents: 40000, archived: false },
]
const results = []
const ok = (c, m) => { results.push((c ? 'PASS' : 'FAIL') + ': ' + m); if (!c) process.exitCode = 1 }
const sess = { access_token: 'x.y.z', refresh_token: 'r', token_type: 'bearer', expires_in: 36000, expires_at: Math.floor(Date.now() / 1000) + 36000, user: { id: 'p1', email: 'a@b.c', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: now.toISOString() } }

async function open(url, { signedIn = true, expenses = [] } = {}) {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 1100 } })
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://localhost:5173' }).catch(() => {})
  const reqs = [], errors = []; const page = await ctx.newPage()
  page.on('pageerror', e => errors.push(e.message))
  if (signedIn) await ctx.addInitScript(([k, v]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v) }, [`sb-${REF}-auth-token`, JSON.stringify(sess)])
  await page.route(SB + '/**', async route => {
    const rq = route.request(), u = new URL(rq.url()), p = u.pathname, m = rq.method()
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    const json = (x, s = 200) => route.fulfill({ status: s, contentType: 'application/json', headers: cors, body: JSON.stringify(x) })
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    if (p.startsWith('/rest/v1/rpc/')) return json(p.endsWith('settle_allowance') ? 0 : [])
    if (!p.startsWith('/rest/v1/')) return json({})
    const tb = p.split('/').pop()
    if (m === 'POST' || m === 'PATCH') { reqs.push({ m, tb, body: rq.postData() ? JSON.parse(rq.postData()) : null }); return json([{ id: 'new' }], 201) }
    if (tb === 'expenses') return json(expenses)
    const map = { categories: cats, members: [P], bills: [], bill_payments: [] }
    const single = (rq.headers()['accept'] || '').includes('vnd.pgrst.object'); const rows = map[tb] || []
    return json(single ? (rows[0] ?? null) : rows)
  })
  await page.goto('http://localhost:5173' + url); await page.waitForTimeout(1200)
  return { b, ctx, page, reqs, errors }
}
const posts = s => s.reqs.filter(r => r.m === 'POST' && r.tb === 'expenses')

;(async () => {
  // 1. a good link, signed in
  let s = await open('/#add=1&amount=12,50&note=Boulangerie%20Paul'), pg = s.page
  ok(await pg.locator('h2:text-is("Add expense")').isVisible(), 'the link opens the Add expense form')
  ok(await pg.locator('input[inputmode=decimal]').inputValue() === '12.50', 'amount 12,50 becomes 12.50')
  ok((await pg.locator('.sheet').innerText()).includes('Filled in from Apple Pay'), 'the form says it was filled in from Apple Pay')
  ok(await pg.locator('.sheet input:not([inputmode]):not([type=date])').first().inputValue() === 'Boulangerie Paul', 'the shop name is in the note')
  ok(!pg.url().includes('add=1') && !pg.url().includes('amount=') && !pg.url().includes('#'), 'the link parts are removed from the address: ' + pg.url())
  ok(posts(s).length === 0, 'nothing is saved before the person saves')
  await pg.click('.chip:has-text("Groceries")'); await pg.click('button:text-is("Save")').catch(() => pg.click('.sheet button.primary')); await pg.waitForTimeout(700)
  const p = posts(s)
  ok(p.length === 1 && p[0].body.amount_cents === 1250 && p[0].body.note === 'Boulangerie Paul' && p[0].body.category_id === 'b' && p[0].body.spent_on === todayIso, 'Save sends 1250 cents, the note, the category and today: ' + JSON.stringify(p[0]?.body))
  ok(s.errors.length === 0, 'no page errors ' + s.errors.join('|'))
  await s.b.close()

  // 1b. the older ?-form still works; the #-form never reaches the server
  s = await open('/?add=1&amount=4.20&note=Old%20link'); pg = s.page
  ok(await pg.locator('input[inputmode=decimal]').inputValue() === '4.20', 'the older ?add=1 link still fills the form')
  await s.b.close()
  { const b = await chromium.launch(); const pg2 = await b.newPage(); const seen = []
    pg2.on('request', r => seen.push(r.url())); await pg2.route(SB + '/**', r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '[]' }))
    await pg2.goto('http://localhost:5173/#add=1&amount=12.50&note=Secret%20Shop'); await pg2.waitForTimeout(800)
    ok(!seen.some(u => u.includes('Secret') || u.includes('amount=12.50')), 'the amount and shop in a #-link are not in any request URL'); await b.close() }

  // 2. an unclear amount: refused, form opens empty with the hint
  s = await open('/#add=1&amount=1,000&note=Shop'); pg = s.page
  ok(await pg.locator('input[inputmode=decimal]').inputValue() === '', 'an unclear amount (1,000) leaves the amount empty')
  ok((await pg.locator('.sheet').innerText()).includes('Is that €1,000.00 or €1.00'), 'and asks which one it is')
  await s.b.close()

  // 3. no amount at all
  s = await open('/?add=1&note=Shop'); pg = s.page
  ok((await pg.locator('.sheet').innerText()).includes('We could not read an amount'), 'no amount: says so, form still opens')
  await s.b.close()

  // 4. odd note text is cleaned
  s = await open('/?add=1&amount=3&note=' + encodeURIComponent('A‮B\nC  ' + 'x'.repeat(200))); pg = s.page
  const note = await pg.locator('.sheet input:not([inputmode]):not([type=date])').first().inputValue()
  ok(note.length <= 80 && !note.includes('‮') && !note.includes('\n'), 'note is one clean line of at most 80 characters (' + note.length + ')')
  await s.b.close()

  // 5. possible duplicate
  const same = [{ id: 'e1', member_id: 'p1', category_id: 'b', amount_cents: 1250, note: 'boulangerie  paul', spent_on: todayIso, created_at: now.toISOString(), bill_id: null, edited_at: null, edited_by: null }]
  s = await open('/#add=1&amount=12.50&note=Boulangerie%20Paul', { expenses: same }); pg = s.page
  await pg.click('.chip:has-text("Groceries")'); await pg.click('.sheet button.primary'); await pg.waitForTimeout(600)
  ok(await pg.locator('text=Possible duplicate').count() > 0, 'a payment you already have shows "Possible duplicate"')
  ok(posts(s).length === 0, 'and nothing is saved yet')
  await pg.click('button:text-is("Go back")'); await pg.waitForTimeout(300)
  ok(posts(s).length === 0 && await pg.locator('h2:text-is("Add expense")').isVisible(), '"Go back" keeps the form open and saves nothing')
  await pg.click('.sheet button.primary'); await pg.waitForTimeout(500); await pg.click('button:text-is("Save anyway")'); await pg.waitForTimeout(700)
  ok(posts(s).length === 1, '"Save anyway" saves it')
  await s.b.close()

  // 6. signed out: banner, kept, then used once after sign-in
  s = await open('/#add=1&amount=12.50&note=Cafe', { signedIn: false }); pg = s.page
  ok((await pg.locator('main').innerText()).includes('Sign in to add €12.50 from Apple Pay'), 'signed out: the sign-in screen says what will be added')
  ok(await pg.evaluate(() => !!localStorage.getItem('ff-quick-add')), 'the values are kept while signing in')
  await pg.evaluate(([k, v]) => localStorage.setItem(k, v), [`sb-${REF}-auth-token`, JSON.stringify(sess)])
  await pg.goto('http://localhost:5173/'); await pg.waitForTimeout(1200)
  ok(await pg.locator('input[inputmode=decimal]').inputValue() === '12.50', 'after sign-in the form opens with the kept amount')
  ok(await pg.evaluate(() => !localStorage.getItem('ff-quick-add')), 'the kept copy is used up')
  await pg.goto('http://localhost:5173/'); await pg.waitForTimeout(1000)
  ok(await pg.locator('h2:text-is("Add expense")').count() === 0, 'it does not open again on the next visit')
  await s.b.close()

  // 7. settings card
  s = await open('/'); pg = s.page
  await pg.goto('http://localhost:5173/settings?tab=config'); await pg.waitForTimeout(1000)
  const t = await pg.locator('main').innerText()
  ok(t.includes('Add from Apple Pay') && t.includes('Open URLs') && t.includes('does not appear in Shortcuts'), 'Settings has the Add from Apple Pay card with the steps and the note about Shortcuts')
  await pg.click('button:text-is("Copy the link")'); await pg.waitForTimeout(300)
  const clip = await pg.evaluate(() => navigator.clipboard.readText()).catch(() => '')
  ok(clip === 'http://localhost:5173/#add=1&amount=[Amount]&note=[Merchant]', 'Copy the link puts the link on the clipboard: ' + clip)
  await s.b.close()

  console.log(results.join('\n')); console.log(`${results.filter(r => r.startsWith('PASS')).length}/${results.length} passed`)
})()
