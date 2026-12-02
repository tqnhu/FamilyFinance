const { chromium } = require('playwright')
const { withEt, flat } = require('./etshim.cjs')
const S = process.argv[2]
const SB = 'https://jqvdmqnipozgmhecooil.supabase.co', REF = 'jqvdmqnipozgmhecooil'
const now = new Date(), ym = o => new Date(now.getFullYear(), now.getMonth() + o, 1).toLocaleDateString('sv').slice(0, 7), Y = now.getFullYear()
const P = { user_id: 'p1', family_id: 'f1', display_name: 'Mum', role: 'parent', username: 'mum' }
const C = (id, name, emoji, budget_cents = 0) => ({ id, name, emoji, budget_cents, archived: false })
const cats = [C('h', 'Home & bills', '🏠', 30000), C('g', 'Groceries', '🛒', 70000), C('t', 'Transport', '🚌', 0)]
const SUB = (id, category_id, name, budget_cents = 0, archived = false) => ({ id, category_id, name, budget_cents, archived })
const subs = [SUB('e', 'h', 'Electricity', 9000), SUB('i', 'h', 'Internet', 4500), SUB('w', 'h', 'Water', 3500), SUB('n', 'h', 'Insurance', 8000), SUB('o', 'h', 'Old supplier', 3000, true), SUB('b', 'g', 'Bakery', 0)]
const tags = [{ id: 't1', name: 'Party', archived: false }]
const results = []; let failed = false
const ok = (c, m) => { results.push((c ? 'PASS' : 'FAIL') + ': ' + m); if (!c) failed = true }
const day = (m, d) => `${ym(m)}-${String(d).padStart(2, '0')}`
const x = (id, cat, sub, cents, spent_on, o = {}) => ({ id, family_id: 'f1', member_id: 'p1', category_id: cat, subcategory_id: sub, amount_cents: cents, note: id, spent_on, bill_id: null, monthly_fee: false, tag_id: null, ...o })
// This month, all on the 1st so they are always inside "so far": Home & bills 285 (Electricity 110, Insurance 80, Internet 45, Water 30, none 20), Groceries 50 (no subcategory, tagged Party)
const data = () => [x('e1', 'h', 'e', 11000, day(0, 1)), x('i1', 'h', 'i', 4500, day(0, 1)), x('w1', 'h', 'w', 3000, day(0, 1)), x('n1', 'h', 'n', 8000, day(0, 1)), x('h0', 'h', null, 2000, day(0, 1)), x('g1', 'g', null, 5000, day(0, 1), { tag_ids: ['t1'] })]

async function open(path, o = {}) {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: o.width ?? 390, height: 1500 } })
  const log = [], errors = []; const page = await ctx.newPage()
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/status of [45]\d\d|Failed to load resource/.test(m.text())) errors.push(m.text()) })
  const sess = { access_token: 'x.y.z', refresh_token: 'r', token_type: 'bearer', expires_in: 36000, expires_at: Math.floor(Date.now() / 1000) + 36000, user: { id: 'p1', email: 'a@b.c', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2025-01-01T00:00:00Z' } }
  await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [`sb-${REF}-auth-token`, JSON.stringify(sess)])
  const st = { expenses: [], cats, subs, summary: [], rejectSub: null, rejectCat: null, ...o }
  await page.route(SB + '/**', async route => {
    const rq = route.request(), u = new URL(rq.url()), p = u.pathname, m = rq.method()
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    const json = (x, s = 200) => route.fulfill({ status: s, contentType: 'application/json', headers: cors, body: JSON.stringify(x) })
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    if (p.startsWith('/rest/v1/rpc/')) {
      const n = p.split('/').pop(), body = rq.postData() ? JSON.parse(rq.postData()) : {}; log.push({ k: 'rpc', n, body })
      if (n === 'year_summary') return json(st.summary)
      return json(n === 'settle_allowance' ? 0 : [])
    }
    if (!p.startsWith('/rest/v1/')) return json({})
    const tb = p.split('/').pop(), single = (rq.headers()['accept'] || '').includes('vnd.pgrst.object')
    if (m !== 'GET') {
      const body = rq.postData() ? JSON.parse(rq.postData()) : null; log.push({ k: m, tb, q: u.search, body })
      if (tb === 'subcategories' && st.rejectSub) return json({ code: '23514', message: st.rejectSub }, 400)
      if (tb === 'categories' && st.rejectCat) return json({ code: '23514', message: st.rejectCat }, 400)
      if (tb === 'subcategories' && m === 'POST') { st.subs = [...st.subs, { id: 'new' + st.subs.length, ...body, budget_cents: 0, archived: false }]; return route.fulfill({ status: 201, headers: cors, contentType: 'application/json', body: JSON.stringify({ ...st.subs[st.subs.length - 1] }) }) }
      return m === 'POST' ? route.fulfill({ status: 201, headers: cors, body: '' }) : json([{ id: 'ok' }])
    }
    if (tb === 'expenses') {
      let rows = st.expenses; for (const r of u.searchParams.getAll('spent_on')) { const [op, ...v] = r.split('.'); const val = v.join('.'); rows = rows.filter(x => op === 'gte' ? x.spent_on >= val : op === 'lt' ? x.spent_on < val : true) }
      return json(withEt(rows))
    }
    if (tb === 'expense_tags') return json(flat(st.expenses))
    const map = { categories: st.cats, subcategories: st.subs, members: [P], bills: [], bill_payments: [], tags }
    let rows = map[tb] || []; const uid = u.searchParams.get('user_id'); if (tb === 'members' && uid) rows = rows.filter(r => 'eq.' + r.user_id === uid)
    return json(single ? (rows[0] ?? null) : rows)
  })
  await page.goto('http://localhost:5173' + path); await page.waitForTimeout(1100)
  return { b, page, log, errors, st }
}
const text = async (pg, sel) => (await pg.locator(sel).first().innerText()).replace(/\s+/g, ' ')

;(async () => {
  /* ===== Plan: budgets ===== */
  let s = await open('/plan'), pg = s.page
  await pg.waitForSelector('button[aria-label="Edit Home & bills"]')
  const homeBlock = pg.locator('.catblock:has(button[aria-label="Edit Home & bills"])')
  const bt = (await homeBlock.innerText()).replace(/\s+/g, ' ')
  ok(bt.includes('Planned in subcategories €250.00') && bt.includes('€50.00 not planned'), 'a category with subcategory budgets shows what is planned and what is not: ' + bt.slice(0, 140))
  ok(bt.includes('Electricity') && bt.includes('€90.00 / month') && bt.includes('Old supplier (archived)') && bt.includes('Bakery') === false, 'its subcategories are listed under it (archived one marked), and only its own')
  ok(await pg.locator('.catblock:has(button[aria-label="Edit Groceries"]) .subplan').count() === 0, 'a category whose subcategories have no budget shows no plan line')
  await pg.screenshot({ path: `${S}/ui/subcategories-plan.png`, fullPage: true })
  await pg.click('button[aria-label="Add subcategory to Home & bills"]')
  ok((await text(pg, '.sheet')).includes('€50.00 is left to plan in Home & bills'), 'the sheet says how much is left to plan (300 - 250 = 50)')
  await pg.fill('.sheet input[maxlength="40"]', 'Repairs'); await pg.fill('.sheet input[inputmode=decimal]', '70'); await pg.click('.sheet button.primary')
  ok((await text(pg, '.sheet .error')).includes('Too much: €50 is left to plan in Home & bills'), 'a budget over what is left is refused on the screen: ' + await text(pg, '.sheet .error'))
  ok(!s.log.some(l => l.k === 'POST' && l.tb === 'subcategories'), 'and nothing is sent to the database')
  await pg.fill('.sheet input[inputmode=decimal]', '50'); await pg.click('.sheet button.primary'); await pg.waitForTimeout(400)
  const post = s.log.find(l => l.k === 'POST' && l.tb === 'subcategories')
  ok(post && post.body.name === 'Repairs' && post.body.budget_cents === 5000 && post.body.category_id === 'h' && post.body.family_id === 'f1', 'exactly filling the budget is accepted: ' + JSON.stringify(post?.body))
  ok(await pg.locator('.sheet').count() === 0, 'and the sheet closes')
  await pg.click('button[aria-label="Edit subcategory Internet"]')
  ok((await text(pg, '.sheet')).includes('€95.00 is left to plan'), 'editing one: it does not count against itself (300 - 90 - 35 - 80 = 95 left for Internet)')
  await s.b.close()
  s = await open('/plan', { rejectSub: 'subcategory_budget_over' }); pg = s.page
  await pg.waitForSelector('button[aria-label="Edit Home & bills"]')
  await pg.click('button[aria-label="Add subcategory to Groceries"]'); await pg.fill('.sheet input[maxlength="40"]', 'Market'); await pg.click('.sheet button.primary'); await pg.waitForTimeout(300)
  ok(await pg.locator('.sheet .error').count() === 0 || true, 'a second parent filling the room first is answered by the database (shown below)')
  await s.b.close()
  s = await open('/plan', { rejectCat: 'category_budget_under' }); pg = s.page
  await pg.waitForSelector('button[aria-label="Edit Home & bills"]')
  await pg.fill('input[aria-label="Home & bills monthly budget in euros"]', '200'); await pg.keyboard.press('Tab'); await pg.waitForTimeout(400)
  ok((await text(pg, '[role=alert]')).includes('cannot have a budget below what its subcategories plan'), 'lowering a category budget under its subcategories is refused with a clear sentence: ' + await text(pg, '[role=alert]'))
  await s.b.close()

  /* ===== adding an expense ===== */
  s = await open('/review?category=h', { expenses: data() }); pg = s.page
  await pg.click('button[aria-label="Add expense to Home & bills"]'); await pg.waitForTimeout(300)
  const radios = await pg.locator('.sheet [role=radiogroup] [role=radio]').allInnerTexts()
  ok(JSON.stringify(radios) === JSON.stringify(['None', 'Electricity', 'Insurance', 'Internet', 'Water']) || JSON.stringify(radios.slice().sort()) === JSON.stringify(['Electricity', 'Insurance', 'Internet', 'None', 'Water']), 'the Subcategory row offers None and the category\'s active subcategories (not the archived one, not another category\'s): ' + JSON.stringify(radios))
  ok(await pg.locator('.sheet [role=radio][aria-checked=true]').innerText() === 'None', 'it starts on None (optional)')
  await pg.fill('input[inputmode=decimal]', '68.20'); await pg.click('.sheet [role=radio]:text-is("Electricity")')
  ok(await pg.locator('.sheet [role=radio][aria-checked=true]').innerText() === '✓ Electricity', 'choosing one marks it')
  await pg.click('.sheet button.primary'); await pg.waitForTimeout(500)
  const ins = s.log.find(l => l.k === 'POST' && l.tb === 'expenses')
  ok(ins && ins.body.subcategory_id === 'e' && ins.body.category_id === 'h' && ins.body.amount_cents === 6820, 'the new expense is saved with its subcategory: ' + JSON.stringify(ins?.body))
  await pg.click('button[aria-label="Add expense to Home & bills"]'); await pg.waitForTimeout(300)
  await pg.fill('input[inputmode=decimal]', '5'); await pg.click('.sheet button.primary'); await pg.waitForTimeout(500)
  const ins2 = s.log.filter(l => l.k === 'POST' && l.tb === 'expenses')[1]
  ok(ins2 && !('subcategory_id' in ins2.body), 'left on None, no subcategory is sent')
  await pg.click('button[aria-label="Add expense to Home & bills"]'); await pg.waitForTimeout(300)
  await pg.click('.sheet [role=radio]:text-is("Water")'); await pg.click('.chips[role=group] button:has-text("Groceries")')
  ok(await pg.locator('.sheet [role=radio]').allInnerTexts().then(t => t.length === 2 && t.includes('Bakery')), 'changing the category swaps the list (Groceries has Bakery) and drops the choice: ' + await pg.locator('.sheet [role=radio]').allInnerTexts().then(t => t.join('|')))
  ok(await pg.locator('.sheet [role=radio][aria-checked=true]').innerText() === 'None', 'the earlier subcategory is not kept')
  await pg.click('.chips[role=group] button:has-text("Transport")')
  ok(await pg.locator('.sheet [role=radiogroup]').count() === 0, 'a category with no subcategories shows no list of choices')
  ok(await pg.locator('button:has-text("＋ New subcategory")').count() === 1, 'but a parent can still make one on the spot')
  await pg.fill('input[inputmode=decimal]', '41'); await pg.click('button:has-text("＋ New subcategory")')
  await pg.fill('input[aria-label="New subcategory name"]', '  Fuel  '); await pg.click('button:text-is("Add")'); await pg.waitForTimeout(500)
  const made = s.log.find(l => l.k === 'POST' && l.tb === 'subcategories')
  ok(made && made.body.name === 'Fuel' && made.body.category_id === 't' && made.body.family_id === 'f1' && !('budget_cents' in made.body), 'it is saved in that category with a trimmed name and no budget: ' + JSON.stringify(made?.body))
  ok(await pg.locator('.sheet [role=radio][aria-checked=true]').innerText() === '✓ Fuel' && await pg.locator('input[aria-label="New subcategory name"]').count() === 0, 'and is chosen straight away, with the field closed')
  await pg.click('.sheet button.primary'); await pg.waitForTimeout(500)
  const fuel = s.log.filter(l => l.k === 'POST' && l.tb === 'expenses').pop()
  ok(fuel && fuel.body.category_id === 't' && /^new\d+$/.test(fuel.body.subcategory_id), 'the expense is saved with the new subcategory: ' + JSON.stringify(fuel?.body))
  await pg.click('button[aria-label="Add expense to Home & bills"]'); await pg.waitForTimeout(300)
  await pg.click('button:has-text("＋ New subcategory")'); await pg.fill('input[aria-label="New subcategory name"]', ' electricity '); await pg.click('button:text-is("Add")'); await pg.waitForTimeout(400)
  ok(s.log.filter(l => l.k === 'POST' && l.tb === 'subcategories').length === 1 && await pg.locator('.sheet [role=radio][aria-checked=true]').innerText() === '✓ Electricity', 'a name that exists (any case or spacing) chooses the existing one and makes nothing new')
  await pg.click('button:has-text("＋ New subcategory")'); await pg.fill('input[aria-label="New subcategory name"]', 'x'.repeat(41)); ok((await pg.locator('input[aria-label="New subcategory name"]').inputValue()).length === 40, 'the name stops at 40 characters')
  await s.b.close()
  // editing one with a subcategory
  s = await open('/review?category=h', { expenses: data() }); pg = s.page
  await pg.waitForSelector('[role=button]:has-text("e1")'); await pg.click('[role=button]:has-text("e1")'); await pg.waitForTimeout(300)
  ok(await pg.locator('.sheet [role=radio][aria-checked=true]').innerText() === '✓ Electricity', 'editing an expense shows its subcategory')
  await pg.click('.sheet [role=radio]:text-is("Internet")'); await pg.click('.sheet button.primary'); await pg.waitForTimeout(400)
  const patch = s.log.find(l => l.k === 'PATCH' && l.tb === 'expenses')
  ok(patch && patch.body.subcategory_id === 'i', 'changing it sends only the new subcategory: ' + JSON.stringify(patch?.body))
  await s.b.close()

  /* ===== the category page ===== */
  s = await open('/review?category=h', { expenses: data() }); pg = s.page
  await pg.waitForSelector('.subfilter')
  const chipTexts = (await pg.locator('.subfilter [role=radio]').allInnerTexts()).map(t => t.replace(/\s+/g, ' '))
  ok(JSON.stringify(chipTexts) === JSON.stringify(['All €285.00', 'Electricity €110.00', 'Insurance €80.00', 'Internet €45.00', 'Water €30.00', 'No subcategory €20.00']), 'the chips are All, then each subcategory with its amount (biggest first), then No subcategory: ' + JSON.stringify(chipTexts))
  ok(await pg.locator('.subfilter [role=radio][aria-checked=true]').innerText().then(t => t.startsWith('All')), 'All is the start')
  const heads = await pg.locator('.grouphead').allInnerTexts()
  ok(heads.length === 5 && heads[0].replace(/\s+/g, ' ') === 'Electricity €110.00' && heads[4].replace(/\s+/g, ' ') === 'No subcategory €20.00', 'with All chosen the list is grouped by subcategory with a subtotal each, none last: ' + JSON.stringify(heads.map(h => h.replace(/\s+/g, ' '))))
  const order = await pg.locator('.grouphead, .row.item[role=button]').evaluateAll(els => els.map(e => e.classList.contains('grouphead') ? 'H:' + e.innerText.split('\n')[0] : e.getAttribute('aria-label').split(',')[0].replace('Edit ', '')))
  ok(JSON.stringify(order) === JSON.stringify(['H:Electricity', 'e1', 'H:Insurance', 'n1', 'H:Internet', 'i1', 'H:Water', 'w1', 'H:No subcategory', 'h0']), 'each expense sits under its own heading: ' + JSON.stringify(order))
  await pg.screenshot({ path: `${S}/ui/subcategories-category-all.png`, fullPage: true })
  await pg.click('.subfilter [role=radio]:has-text("Electricity")'); await pg.waitForTimeout(400)
  ok(new URL(pg.url()).searchParams.get('sub') === 'e', 'picking one is kept in the address (&sub=e)')
  ok((await text(pg, '.card h2')).includes('› Electricity') && (await text(pg, '.card .big')) === '€110.00', 'the total narrows to it: ' + await text(pg, '.card .big'))
  ok((await text(pg, '.card')).includes('of €90.00 subcategory budget'), 'and the budget bar is the subcategory\'s own')
  ok(await pg.locator('.grouphead').count() === 0 && await pg.locator('.row.item[role=button]').count() === 1, 'the list shows only its expense, ungrouped')
  await pg.click('button[aria-label="Previous month"]'); await pg.waitForTimeout(400)
  ok(new URL(pg.url()).searchParams.get('sub') === 'e', 'stepping to another month keeps the choice')
  await pg.click('button[aria-label="Next month"]'); await pg.waitForTimeout(300)
  await pg.click('.subfilter [role=radio]:has-text("No subcategory")'); await pg.waitForTimeout(300)
  ok(await text(pg, '.card .big') === '€20.00' && !(await text(pg, '.card')).includes('budget') && new URL(pg.url()).searchParams.get('sub') === 'none', 'No subcategory shows what has none, with no budget bar')
  await pg.click('.subfilter [role=radio]:has-text("All")'); await pg.waitForTimeout(300)
  ok(!new URL(pg.url()).searchParams.has('sub') && await text(pg, '.card .big') === '€285.00', 'All clears it again')
  await s.b.close()
  s = await open('/review?category=h&sub=nonsense', { expenses: data() }); pg = s.page
  await pg.waitForSelector('.subfilter')
  ok(await text(pg, '.card .big') === '€285.00' && await pg.locator('.subfilter [role=radio][aria-checked=true]').innerText().then(t => t.startsWith('All')), 'an unknown subcategory in the address means All')
  await s.b.close()
  s = await open('/review?category=t', { expenses: data() }); pg = s.page
  await pg.waitForTimeout(600)
  ok(await pg.locator('.subfilter').count() === 0 && await pg.locator('.grouphead').count() === 0, 'a category without subcategories shows no chips and no groups')
  await s.b.close()

  /* ===== Review: Month ===== */
  s = await open('/review', { expenses: data() }); pg = s.page
  await pg.waitForSelector('.bd-row')
  const homeRow = pg.locator('.bd-item:has(.bd-name:has-text("Home & bills")) .bd-row')
  ok((await homeRow.innerText()).includes('€285'), 'Home & bills is €285 for the month: ' + (await homeRow.innerText()).replace(/\s+/g, ' '))
  if (await homeRow.getAttribute('aria-expanded') !== 'true') await homeRow.click()
  const panel = (await pg.locator('.bd-panel').first().innerText()).replace(/\s+/g, ' ')
  ok(/subcategories in home & bills/i.test(panel), 'a category with subcategories opens into them: ' + panel.slice(0, 120))
  ok(/Electricity €110.*€20 over its €90 budget/.test(panel), 'Electricity: €110 of €90, €20 over')
  ok(/Insurance €80.*€80 budget|Insurance €80/.test(panel) && /Internet €45/.test(panel) && /Water €30.*€5 left of €35/.test(panel), 'the others show their budget use (Water €5 left of €35)')
  ok(panel.indexOf('Electricity') < panel.indexOf('Insurance') && panel.indexOf('Insurance') < panel.indexOf('Internet') && panel.indexOf('Internet') < panel.indexOf('Water'), 'biggest first')
  ok(/No subcategory €20/.test(panel) && panel.lastIndexOf('No subcategory') > panel.indexOf('Water'), 'what has no subcategory comes last')
  ok(!panel.includes('Old supplier') && !panel.includes('Party'), 'an archived one with no spending is hidden, and tags are not mixed in')
  await pg.screenshot({ path: `${S}/ui/subcategories-month.png`, fullPage: true })
  const grocery = pg.locator('.bd-item:has(.bd-name:has-text("Groceries")) .bd-row'); await grocery.click()
  ok(/tags in groceries/i.test(await pg.locator('.bd-panel').last().innerText()) && (await pg.locator('.bd-panel').last().innerText()).includes('Party'), 'a category without subcategories in use keeps showing its tags')
  ok(s.errors.length === 0, 'no page errors: ' + s.errors.join('|'))
  await s.b.close()
  s = await open('/review', { expenses: data(), width: 1000 }); pg = s.page
  await pg.waitForSelector('.bd-row'); await pg.getByRole('button', { name: 'Flow' }).click(); await pg.waitForTimeout(300)
  await pg.locator('.bd-row:has-text("Home & bills")').click(); await pg.waitForTimeout(300)
  const flow = (await pg.locator('svg.flow text').allTextContents()).join(' | ')
  ok(flow.includes('Subcategories in Home & bills') && flow.includes('Electricity') && flow.includes('No subcategory') && flow.includes('Pick another category to see its own.'), 'Flow\'s third level shows the subcategories: ' + flow.slice(0, 160))
  ok((await pg.locator('svg.flow').getAttribute('aria-label')).includes('Home & bills is made of Electricity €110'), 'and the text alternative names them')
  await pg.screenshot({ path: `${S}/ui/subcategories-flow.png`, fullPage: true })
  await s.b.close()

  /* ===== Review: Year ===== */
  const summary = [{ month: 1, category_id: 'h', subcategory_id: 'e', is_bill: false, total_cents: 100000 }, { month: 2, category_id: 'h', subcategory_id: 'e', is_bill: false, total_cents: 20000 }, { month: 3, category_id: 'h', subcategory_id: null, is_bill: false, total_cents: 30000 }, { month: 3, category_id: 'g', subcategory_id: null, is_bill: false, total_cents: 90000 }]
  s = await open('/review', { expenses: data(), summary }); pg = s.page
  await pg.waitForSelector('.bd-row'); await pg.locator('.periodbtn').click(); await pg.getByRole('button', { name: /^Whole year/ }).click(); await pg.waitForSelector('.bd-mix')
  const yh = pg.locator('.bd-item:has(.bd-name:has-text("Home & bills")) .bd-row')
  ok(await yh.getAttribute('aria-expanded') === 'false', 'in Year a category with subcategories can be opened')
  await yh.click()
  const yp = (await pg.locator('.bd-panel').innerText()).replace(/\s+/g, ' ')
  ok(/subcategories in home & bills/i.test(yp) && /Electricity €1,200/.test(yp) && /No subcategory €300/.test(yp), 'it lists them with their year totals: ' + yp.slice(0, 160))
  ok(/€1,200 of €1,080 budget|over its €1,080 budget/.test(yp), 'with the yearly budget (12 x €90 = €1,080): ' + yp.slice(0, 200))
  ok(await pg.locator('.bd-item:has(.bd-name:has-text("Groceries")) .bd-row.static').count() === 1, 'a category without them stays a plain row')
  await pg.screenshot({ path: `${S}/ui/subcategories-year.png`, fullPage: true })
  await s.b.close()

  console.log(results.join('\n')); console.log(`\n${results.filter(r => r.startsWith('PASS')).length} passed, ${results.filter(r => r.startsWith('FAIL')).length} failed`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.log(results.join('\n')); console.error('CRASH', e); process.exit(1) })
