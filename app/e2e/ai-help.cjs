const { chromium } = require('playwright')
const { withEt, flat } = require('./etshim.cjs')
const S = process.argv[2]
const SB = 'https://jqvdmqnipozgmhecooil.supabase.co', REF = 'jqvdmqnipozgmhecooil'
const now = new Date(), ym = o => new Date(now.getFullYear(), now.getMonth() + o, 1).toLocaleDateString('sv').slice(0, 7)
const P = { user_id: 'p1', family_id: 'f1', display_name: 'Mum', role: 'parent', username: 'mum' }
const cats = [{ id: 'g', name: 'Groceries', emoji: '🛒', budget_cents: 0, archived: false }, { id: 'e', name: 'Eating out', emoji: '🍕', budget_cents: 0, archived: false }, { id: 't', name: 'Transport', emoji: '🚌', budget_cents: 0, archived: false }, { id: 'f', name: 'Fun', emoji: '🎮', budget_cents: 0, archived: false }, { id: 'o', name: 'Other', emoji: '📦', budget_cents: 0, archived: false }]
const KID = { user_id: 'k1', family_id: 'f1', display_name: 'Mia', role: 'child', username: 'mia' }
const installDialogs = require('./lib/dialogs.cjs')
const results = []; let failed = false
const ok = (c, m) => { results.push((c ? 'PASS' : 'FAIL') + ': ' + m); if (!c) failed = true }
const x = (id, cat, cents, spent_on, o = {}) => ({ id, family_id: 'f1', member_id: 'p1', category_id: cat, amount_cents: cents, note: id, spent_on, bill_id: null, monthly_fee: false, tag_id: null, annual_fee: false, edited_at: null, edited_by: null, receipt_path: null, created_at: spent_on + 'T10:00:00Z', ...o })

async function open(path, o = {}) {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: o.width ?? 390, height: 1500 } })
  const log = [], errors = []; const page = await ctx.newPage()
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/status of [45]\d\d|Failed to load resource/.test(m.text())) errors.push(m.text()) })
  await installDialogs(page)
  const sess = { access_token: 'x.y.z', refresh_token: 'r', token_type: 'bearer', expires_in: 36000, expires_at: Math.floor(Date.now() / 1000) + 36000, user: { id: o.asKid ? 'k1' : 'p1', email: 'a@b.c', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: now.toISOString() } }
  await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [`sb-${REF}-auth-token`, JSON.stringify(sess)])
  const st = { expenses: [], fam: { id: 'f1', name: 'The Smiths', ai_help: o.ai }, ...o }
  await page.route(SB + '/**', async route => {
    const rq = route.request(), u = new URL(rq.url()), p = u.pathname, m = rq.method()
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    const json = (v, s = 200) => route.fulfill({ status: s, contentType: 'application/json', headers: cors, body: JSON.stringify(v) })
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    if (p.startsWith('/functions/v1/suggest-categories')) {
      const body = JSON.parse(rq.postData()); log.push({ k: 'AI', body })
      if (st.aiFail) return route.fulfill({ status: 503, contentType: 'application/json', headers: cors, body: JSON.stringify({ error: 'not_configured', message: 'AI help is not set up yet: the API key has not been added.' }) })
      return json({ suggestions: body.rows.map(r => st.aiAnswer(r, body)) })
    }
    if (p.startsWith('/rest/v1/rpc/')) { const n = p.split('/').pop(); if (n === 'set_ai_help') { const b = JSON.parse(rq.postData()); log.push({ k: 'rpc', n, b }); st.fam.ai_help = b.enabled; return json(b.enabled) } return json(n === 'settle_allowance' ? 0 : []) }
    if (!p.startsWith('/rest/v1/')) return json({})
    const tb = p.split('/').pop(), single = (rq.headers()['accept'] || '').includes('vnd.pgrst.object')
    if (m === 'POST') { log.push({ k: 'POST', tb, body: JSON.parse(rq.postData()) }); return route.fulfill({ status: 201, headers: cors, body: '' }) }
    if (m === 'PATCH' || m === 'DELETE') { log.push({ k: m, tb, q: u.search, body: rq.postData() ? JSON.parse(rq.postData()) : null }); return json([{ id: 'ok' }]) }
    if (tb === 'expenses' && u.searchParams.get('category_id') === 'not.is.null') return json(st.history || [])
    if (tb === 'expenses') {
      let rows = st.expenses; for (const r of u.searchParams.getAll('spent_on')) { const [op, ...v] = r.split('.'); const val = v.join('.'); rows = rows.filter(e => op === 'gte' ? e.spent_on >= val : op === 'lt' ? e.spent_on < val : true) }
      return json(withEt([...rows].sort((a, c) => c.spent_on.localeCompare(a.spent_on))))
    }
    if (tb === 'families') return json(single ? st.fam : [st.fam])
    const map = { categories: cats, members: [P, KID], bills: [], bill_payments: [], tags: [], subcategories: [] }
    let rows = map[tb] || []; const uid = u.searchParams.get('user_id'); if (tb === 'members' && uid) rows = rows.filter(r => 'eq.' + r.user_id === uid)
    return json(single ? (rows[0] ?? null) : rows)
  })
  await page.goto('http://localhost:5173' + path); await page.waitForTimeout(1100)
  return { b, page, log, errors, st }
}

const aiCalls = s => s.log.filter(l => l.k === 'AI')
const posts = s => s.log.filter(l => l.k === 'POST' && l.tb === 'expenses').flatMap(l => Array.isArray(l.body) ? l.body : [l.body])
const csv = ['Date,Description,Amount', '2026-03-01,Albert Heijn 1042,-23.45', '2026-03-03,SUMUP *PHO SAIGON,-32.40', '2026-03-04,PAYPAL *TOYBOX 35314,-24.99', '2026-03-05,REVOLUT*1234 TOPUP,-50.00'].join('\n')
// the pretend AI: pho = sure, toybox = maybe, topup = cannot tell
const answer = (r, body) => /PHO/.test(r.note) ? { i: r.i, category_id: 'e', subcategory_id: null, confidence: 'high', reason: 'A Vietnamese restaurant.' }
  : /TOYBOX/.test(r.note) ? { i: r.i, category_id: 'f', subcategory_id: null, confidence: 'medium', reason: 'A toy shop; could be a gift.' }
  : { i: r.i, category_id: null, subcategory_id: null, confidence: 'low', reason: 'Looks like a transfer.' }
const upload = async (pg, text = csv) => { await pg.setInputFiles('input[type=file]', { name: 'bank.csv', mimeType: 'text/csv', buffer: Buffer.from(text) }); await pg.waitForSelector('.imp-row'); await pg.waitForTimeout(500) }
const chip = async (pg, t) => (await pg.locator(`.imp-row:has-text("${t}") .chip-label`).first().textContent()).trim()
const catOf = (pg, t) => pg.locator(`.imp-row:has-text("${t}") select`).first().evaluate(e => e.options[e.selectedIndex].text)

;(async () => {
  /* ===== off by default: nothing about AI on the import, only a hint for parents ===== */
  let s = await open('/plan?tab=import', { ai: false, aiAnswer: answer }), pg = s.page
  await upload(pg)
  ok(await pg.locator('.ai-bar').count() === 0 && await pg.locator('text=Suggest with AI').count() === 0, 'AI off: no AI button on the import')
  ok((await pg.locator('main').innerText()).includes('Parents can turn it on in Settings, Family'), 'AI off: a parent is told where to turn it on')
  ok(aiCalls(s).length === 0, 'AI off: nothing is sent anywhere')
  await s.b.close()

  /* ===== a child never sees it ===== */
  s = await open('/', { ai: true, asKid: true, aiAnswer: answer }); pg = s.page
  ok(await pg.locator('.ai-bar').count() === 0 && await pg.locator('text=Suggest with AI').count() === 0, 'a child sees no AI help')
  await s.b.close()

  /* ===== on: the import ===== */
  s = await open('/plan?tab=import', { ai: true, aiAnswer: answer }); pg = s.page
  await upload(pg)
  ok(await pg.locator('.ai-bar').count() === 1 && (await pg.locator('.ai-bar').innerText()).includes('3 rows need you'), 'AI on: the bar says 3 rows need you: ' + (await pg.locator('.ai-bar').innerText()).replace(/\n/g, ' '))
  ok((await pg.locator('.ai-bar').innerText()).includes('Only their description, amount and date are sent'), 'it says what is sent')
  ok(aiCalls(s).length === 0, 'nothing is sent until the button is pressed')
  await pg.click('button:has-text("Suggest with AI")'); await pg.waitForTimeout(900)
  const sent = aiCalls(s)
  ok(sent.length === 1 && sent[0].body.rows.length === 3, 'one request, only the 3 rows that need help (not the known supermarket)')
  ok(sent[0].body.rows.every(r => Object.keys(r).sort().join() === 'cents,date,i,note') && !JSON.stringify(sent[0].body).includes('Mum') && !JSON.stringify(sent[0].body).includes('p1'), 'each row has only description, amount and date; no names or ids of people')
  ok(sent[0].body.categories.length === cats.length && sent[0].body.categories.every(c => c.id && c.name && Array.isArray(c.subs)), 'the family\'s categories are the only choices offered')
  ok(await chip(pg, 'PHO') === 'AI' && (await catOf(pg, 'PHO')).includes('Eating out'), 'the sure one is applied and marked AI')
  ok(await chip(pg, 'TOYBOX') === 'Unsure' && (await pg.locator('.imp-row:has-text("TOYBOX")').innerText()).includes('AI suggests 🎮 Fun (medium)') && (await catOf(pg, 'TOYBOX')).includes('Other'), 'the maybe is only offered: AI suggests Fun (medium), with its reason')
  ok(await chip(pg, 'REVOLUT') === 'Unsure' && !(await pg.locator('.imp-row:has-text("REVOLUT")').innerText()).includes('AI suggests'), 'a row the AI cannot place is left for you')
  ok(await chip(pg, 'Albert') === 'Rule', 'rows the rules placed are untouched')
  ok((await pg.locator('.ai-bar').innerText()).includes('1 sure one is already accepted, 1 wait for you'), 'the bar counts: ' + (await pg.locator('.ai-bar').innerText()).replace(/\n/g, ' '))
  await pg.click('.imp-row:has-text("TOYBOX") button:has-text("Accept")'); await pg.waitForTimeout(300)
  ok(await chip(pg, 'TOYBOX') === 'AI' && (await catOf(pg, 'TOYBOX')).includes('Fun'), 'accepting one applies it')
  await pg.selectOption('.imp-row:has-text("REVOLUT") select', 'g'); await pg.waitForTimeout(200)
  await pg.click('button.primary:has-text("Import 4")'); await pg.waitForTimeout(900)
  const p = posts(s)
  ok(p.length === 4 && p.find(r => /PHO/.test(r.note)).category_id === 'e' && p.find(r => /TOYBOX/.test(r.note)).category_id === 'f' && p.find(r => /REVOLUT/.test(r.note)).category_id === 'g', 'the import saves the accepted AI categories and your own choice')
  const rules = s.log.filter(l => l.k === 'POST' && l.tb === 'classification_rules').flatMap(l => Array.isArray(l.body) ? l.body : [l.body])
  ok(rules.some(r => /paypal/i.test(r.pattern) && r.category_id === 'f') && rules.some(r => /revolut/i.test(r.pattern) && r.category_id === 'g'), 'what you accepted or chose is remembered as rules')
  ok(!rules.some(r => /pho/i.test(r.pattern)), 'a sure one you did not touch is not turned into a rule')
  ok(s.errors.length === 0, 'import: no console errors: ' + s.errors.join(' | '))
  await s.b.close()

  /* ===== Accept all, and Not this ===== */
  s = await open('/plan?tab=import', { ai: true, aiAnswer: answer }); pg = s.page
  await upload(pg); await pg.click('button:has-text("Suggest with AI")'); await pg.waitForTimeout(900)
  await pg.click('.imp-row:has-text("PHO") button:has-text("Not this")'); await pg.waitForTimeout(200)
  ok(await chip(pg, 'PHO') === 'Unsure', '"Not this" takes a sure suggestion back')
  await pg.click('button:has-text("Accept all 2")'); await pg.waitForTimeout(300)
  ok(await chip(pg, 'PHO') === 'AI' && await chip(pg, 'TOYBOX') === 'AI', '"Accept all" accepts every suggestion')
  await s.b.close()

  /* ===== wide table ===== */
  s = await open('/plan?tab=import', { ai: true, aiAnswer: answer, width: 1280 }); pg = s.page
  await pg.setViewportSize({ width: 1280, height: 1000 }); await pg.reload(); await pg.waitForTimeout(1000)
  await pg.setInputFiles('input[type=file]', { name: 'bank.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) }); await pg.waitForSelector('.imp-trow:not(.imp-thead)'); await pg.waitForTimeout(400)
  await pg.click('button:has-text("Suggest with AI")'); await pg.waitForTimeout(900)
  ok(await pg.locator('.imp-trow:has-text("PHO") .chip-label.ai').count() === 1 && (await pg.locator('.imp-trow:has-text("TOYBOX")').innerText()).includes('AI suggests'), 'wide table: the AI chip and the offer show in the table')
  await s.b.close()

  /* ===== failure: the import still works ===== */
  s = await open('/plan?tab=import', { ai: true, aiFail: true, aiAnswer: answer }); pg = s.page
  await upload(pg); await pg.click('button:has-text("Suggest with AI")'); await pg.waitForTimeout(900)
  ok((await pg.locator('.ai-bar').innerText()).includes('AI help is not set up yet'), 'a failed request says why, in plain words')
  ok(await chip(pg, 'PHO') === 'Unsure' && await pg.locator('button:has-text("Suggest with AI")').isEnabled(), 'nothing changed and you can try again')
  await pg.selectOption('.imp-row:has-text("PHO") select', 'e'); await pg.selectOption('.imp-row:has-text("TOYBOX") select', 'f'); await pg.selectOption('.imp-row:has-text("REVOLUT") select', 'g')
  await pg.click('button.primary:has-text("Import 4")'); await pg.waitForTimeout(800)
  ok(posts(s).length === 4, 'and the import works as it always did')
  await s.b.close()

  /* ===== Tidy up Other ===== */
  const oth = { id: 'o', name: 'Other', emoji: '📦', budget_cents: 0, archived: false }
  const mk = (id, note, cents, d) => x(id, 'o', cents, d, { note })
  const tidyData = [mk('t1', 'SUMUP *PHO SAIGON', 3240, '2026-03-03'), mk('t2', 'PAYPAL *TOYBOX 35314', 2499, '2026-03-04'), mk('t3', 'REVOLUT*1234 TOPUP', 5000, '2026-03-05'), mk('t4', 'Albert Heijn 1042', 2345, '2026-03-01')]
  const openTidy = async o => { const r = await open('/plan?tab=rules', { expenses: tidyData, cats: [...cats, oth], aiAnswer: answer, ...o }); await r.page.locator('button:has-text("Tidy up Other")').click(); await r.page.waitForSelector('.tidy-row'); return r }
  s = await openTidy({ ai: false }); pg = s.page
  ok(await pg.locator('.ai-bar').count() === 0, 'Tidy up, AI off: no button')
  await s.b.close()
  s = await openTidy({ ai: true }); pg = s.page
  ok(await pg.locator('.tidy-row').count() === 4 && await pg.locator('.tidy-row .chip-label.unsure').count() === 3 && (await pg.locator('.ai-bar').innerText()).includes('these 3'), 'Tidy up, AI on: the rules place 1; the button offers the other 3')
  await pg.click('button:has-text("Suggest with AI")'); await pg.waitForTimeout(900)
  const tc = aiCalls(s)
  ok(tc.length === 1 && tc[0].body.rows.length === 3 && !tc[0].body.categories.some(c => c.name === 'Other'), 'one request for the 3 rows, and Other is not offered as a choice')
  ok(await pg.locator('.tidy-row .chip-label.ai').count() === 2 && await pg.locator('.tidy-row .chip-label.unsure').count() === 1, 'two AI suggestions fill in their rows (the third stays without one)')
  const row = t => pg.locator(`.tidy-row:has-text("${t}")`)
  ok((await row('PHO').innerText()).includes('AI') && await row('PHO').locator('input').isChecked() && !(await row('TOYBOX').locator('input').isChecked()), 'the sure one is ticked, the maybe is only offered')
  ok((await row('PHO').innerText()).includes('AI: A Vietnamese restaurant.'), 'with the AI\'s reason')
  await pg.click('button.primary:has-text("Move 2")'); await pg.waitForTimeout(900)
  const moves = s.log.filter(l => l.k === 'PATCH' && l.tb === 'expenses')
  ok(moves.length >= 1 && moves.some(m => m.body && m.body.category_id === 'e'), 'Move saves the ticked suggestions (Eating out)')
  ok(s.errors.length === 0, 'tidy: no console errors: ' + s.errors.join(' | '))
  await s.b.close()

  /* ===== the switch in Settings ===== */
  s = await open('/settings?tab=family', { ai: false, aiAnswer: answer }); pg = s.page
  const sw = pg.locator('.ai-switch input')
  ok(await sw.count() === 1 && !(await sw.isChecked()), 'Settings: the switch is off')
  ok((await pg.locator('.ai-switch').innerText()).includes('never names, account numbers or photos'), 'it says what is and is not sent')
  await sw.click(); await pg.waitForTimeout(700)
  ok(s.log.some(l => l.k === 'rpc' && l.n === 'set_ai_help' && l.b.enabled === true) && await sw.isChecked(), 'turning it on asks the database and shows on')
  await sw.click(); await pg.waitForTimeout(700)
  ok(s.log.some(l => l.k === 'rpc' && l.b && l.b.enabled === false) && !(await sw.isChecked()), 'and off again')
  await s.b.close()
  s = await open('/settings?tab=family', { ai: false, asKid: true }); pg = s.page
  ok(await pg.locator('.ai-switch').count() === 0, 'a child has no switch')
  await s.b.close()

  console.log(results.join('\n')); console.log(`\n${results.filter(r => r.startsWith('PASS')).length} passed, ${results.filter(r => r.startsWith('FAIL')).length} failed`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.log(results.join('\n')); console.error('CRASH', e); process.exit(1) })
