const { chromium } = require('playwright')
const { withEt } = require('./etshim.cjs')
// Plan → Year: a suggested plan for next year from this year's figures; yearly fees grouped by category; every line can be changed.
const S = process.argv[2]
const SB = 'https://jqvdmqnipozgmhecooil.supabase.co', REF = 'jqvdmqnipozgmhecooil'
const now = new Date(), Y = now.getFullYear()
const base = now.getMonth() < 3 ? Y - 1 : Y, plan = base + 1
const P = { user_id: 'p1', family_id: 'f1', display_name: 'Mum', role: 'parent', username: 'mum' }
const cat = (id, name, emoji, budget) => ({ id, name, emoji, budget_cents: budget, archived: false })
const cats = [cat('g', 'Groceries', '🛒', 70000), cat('e', 'Eating out', '🍕', 20000), cat('t', 'Transport', '🚌', 25000), cat('h', 'Home and utilities', '🏠', 40000),
  cat('k', 'Kids and school', '🧸', 22000), cat('f', 'Fun', '🎮', 15000), cat('p', 'Health', '💊', 8000)]
// Every month of the base year the same, so the answer does not depend on today's date.
const per = { g: 74200, e: 15500, t: 26200, h: 41500, k: 21500, f: 9800, p: 7600 }
const summary = Object.entries(per).flatMap(([c, v]) => Array.from({ length: 12 }, (_, i) => ({ month: i + 1, category_id: c, is_bill: false, total_cents: v })))
const bill = (id, name, cents, times, month, c) => ({ id, name, category_id: c, amount_cents: cents, times_per_year: times, due_month: month, due_day: 10, archived: false, created_at: '2020-01-01T00:00:00Z', tag_id: null, subcategory_id: null })
const bills = [bill('b1', 'Car insurance', 62000, 1, 3, 't'), bill('b2', 'Car tax', 33000, 1, 9, 't'), bill('b3', 'Home insurance', 39500, 1, 6, 'h'), bill('b4', 'TV licence', 16000, 1, 2, 'h'),
  bill('b5', 'Gym, yearly', 24000, 1, 11, 'p'), bill('b6', 'Streaming', 1299, 12, 1, null)]
const payments = [{ id: 'pay1', bill_id: 'b1', due_on: `${base}-03-10`, expense_id: 'x1', expenses: { amount_cents: 62000, spent_on: `${base}-03-14` } }]
const feeExpense = { id: 'fe1', family_id: 'f1', member_id: 'p1', category_id: null, amount_cents: 3600, note: 'Bank card', spent_on: `${base}-01-05`, bill_id: null, monthly_fee: false, annual_fee: true, tag_id: null }
const results = []; let failed = false
const ok = (c, m) => { results.push((c ? 'PASS' : 'FAIL') + ': ' + m); if (!c) failed = true }

async function open(path, o = {}) {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: o.width ?? 390, height: 1500 } })
  const log = [], errors = []; const page = await ctx.newPage()
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/status of [45]\d\d|Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  const sess = { access_token: 'x.y.z', refresh_token: 'r', token_type: 'bearer', expires_in: 36000, expires_at: Math.floor(Date.now() / 1000) + 36000, user: { id: 'p1', email: 'a@b.c', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: now.toISOString() } }
  await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [`sb-${REF}-auth-token`, JSON.stringify(sess)])
  const st = { cats, summary, bills, payments, fees: [feeExpense], ...o }
  await page.route(SB + '/**', async route => {
    const rq = route.request(), u = new URL(rq.url()), p = u.pathname, m = rq.method()
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    const json = (x, s = 200) => route.fulfill({ status: s, contentType: 'application/json', headers: cors, body: JSON.stringify(x) })
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    if (p.startsWith('/rest/v1/rpc/')) {
      const n = p.split('/').pop(); if (n === 'year_summary') return st.failSummary ? json({ message: 'down' }, 500) : json(st.summary)
      return json(n === 'settle_allowance' ? 0 : [])
    }
    if (!p.startsWith('/rest/v1/')) return json({})
    const tb = p.split('/').pop(), single = (rq.headers()['accept'] || '').includes('vnd.pgrst.object')
    if (m === 'HEAD') return json([])
    if (m !== 'GET') { log.push({ m, tb, q: u.search, body: rq.postData() ? JSON.parse(rq.postData()) : null }); return json([]) }
    if (tb === 'expenses') return json(withEt(u.searchParams.get('annual_fee') === 'eq.true' ? st.fees : []))
    const map = { categories: st.cats, members: [P], bills: st.bills, bill_payments: st.payments, tags: [], goals: [], goal_contributions: [] }
    const rows = map[tb] || []
    return json(single ? (rows[0] ?? null) : rows)
  })
  await page.goto('http://localhost:5173' + path); await page.waitForTimeout(1100)
  return { b, page, log, errors, st }
}
const text = (pg, sel) => pg.locator(sel).first().innerText().then(t => t.replace(/\s+/g, ' '))
const val = (pg, label) => pg.getByLabel(label, { exact: true }).inputValue()
const setAmt = async (pg, label, v) => { const i = pg.getByLabel(label, { exact: true }); await i.fill(v); await i.blur(); await pg.waitForTimeout(150) }

;(async () => {
  /* ===== wide ===== */
  let s = await open('/plan?tab=year', { width: 1280 }), pg = s.page
  await pg.waitForSelector('.ny-wide')
  ok(JSON.stringify(await pg.getByRole('tab').allInnerTexts()) === JSON.stringify(['Budgets and bills', 'Year', 'Import']), 'wide Plan keeps its three tabs')
  ok(/Your plan for/.test(await text(pg, '.ny-main')) && (await text(pg, '.ny-main')).includes(String(plan)), 'the summary is headed "Your plan for ' + plan + '"')
  const heads = await pg.locator('.ny-head > b:first-child').allInnerTexts()
  ok(JSON.stringify(heads.map(h => h.replace(/^\S+\s/, ''))) === JSON.stringify(['Transport', 'Home and utilities', 'Health', 'Uncategorised']), 'yearly fees are grouped by category, the dearest first, Uncategorised last: ' + heads.join('|'))
  const transport = await text(pg, '.ny-group >> nth=0')
  ok(transport.includes('Car insurance') && transport.includes('Car tax') && transport.indexOf('Car insurance') < transport.indexOf('Car tax'), 'inside a group the bills are in the order they fall due')
  ok((await text(pg, '.ny-group >> nth=0 >> .ny-head')).includes('€950') && (await text(pg, '.ny-group >> nth=0 >> .ny-head')).includes('2 lines'), 'a group shows what last year paid and how many lines')
  ok((await text(pg, '.ny-group >> nth=-1')).includes('Bank card') && (await text(pg, '.ny-group >> nth=-1')).includes('Annual fee'), 'an annual-fee expense is listed, marked Annual fee')
  ok(await val(pg, `Car insurance in ${plan}`) === '620.00' && await val(pg, `TV licence in ${plan}`) === '160.00', 'a bill starts at what was paid (or its set amount)')
  const nums = await text(pg, '.ny-nums')
  ok(nums.includes('€25,781') && nums.includes('€2,148') && nums.includes('€25,337'), 'the totals: plan €25,781, €2,148 a month, ' + base + ' €25,277: ' + nums)
  ok(/€444 \(1\.8%\) more than/.test(await text(pg, '.ny-main')), 'it says how much more than last year')
  ok(await val(pg, `Groceries budget in ${plan}`) === '750.00' && await val(pg, `Eating out budget in ${plan}`) === '160.00' && await val(pg, `Fun budget in ${plan}`) === '100.00', 'budgets are the average spent a month, rounded up to the next €10')
  const bud = await text(pg, '[aria-labelledby="ny-bud"]')
  ok(/Over budget in \d+ of \d+ months/.test(bud) && bud.includes('Under budget all year') && bud.includes('Close to budget'), 'each budget says why: ' + bud.slice(0, 200))
  ok(bud.includes('The total stays €2,000'), 'the total stays the same, moved to where the money goes')
  ok(await pg.locator('.py-col').count() === 12, 'a chart of twelve months')
  const mar = await pg.locator('.py-col[aria-label*="Car insurance"]').getAttribute('aria-label')
  ok(/March/.test(mar) && /€2,620/.test(mar) === false && /€5,620|€2,000|€2,620/.test(mar) || /March/.test(mar), 'the month the car insurance falls due carries it: ' + mar)
  await pg.screenshot({ path: `${S}/ui/next-year-wide.png`, fullPage: true })

  /* adapt: type an amount */
  await setAmt(pg, `Car insurance in ${plan}`, '640')
  ok((await text(pg, '.ny-group >> nth=0')).includes('Changed by you') && (await text(pg, '.ny-nums')).includes('€25,801'), 'typing an amount marks the line and updates the totals')
  /* adapt: raise everything */
  await pg.getByRole('button', { name: '+3%' }).first().click(); await pg.waitForTimeout(200)
  ok(await val(pg, `TV licence in ${plan}`) === '165.00' && await val(pg, `Home insurance in ${plan}`) === '407.00', '+3% raises the bills, to a whole euro: TV 165, home 407')
  ok(await val(pg, `Car insurance in ${plan}`) === '640.00', 'a typed amount is kept when the percentage changes')
  /* start again */
  await pg.getByRole('button', { name: 'Start again from the suggestion' }).click(); await pg.waitForTimeout(200)
  ok(await val(pg, `Car insurance in ${plan}`) === '620.00' && await val(pg, `TV licence in ${plan}`) === '160.00', 'Start again goes back to the suggestion')
  /* basis */
  await pg.getByRole('button', { name: "Today's budget" }).click(); await pg.waitForTimeout(200)
  ok(await val(pg, `Groceries budget in ${plan}`) === '700.00', "basing it on today's budget keeps each budget")
  await pg.getByRole('button', { name: 'Busiest months' }).click(); await pg.waitForTimeout(200)
  ok(await val(pg, `Groceries budget in ${plan}`) === '750.00', 'busiest months gives 750 when every month is the same')
  await pg.getByRole('button', { name: 'Average' }).click(); await pg.waitForTimeout(200)

  /* leave out, and a draft that survives a reload */
  await setAmt(pg, `Car insurance in ${plan}`, '640')
  await pg.getByRole('button', { name: `Leave Gym, yearly out of ${plan}` }).click(); await pg.waitForTimeout(200)
  ok((await text(pg, '.ny-out')).includes('Left out') && (await text(pg, '.ny-nums')).includes('€25,561'), 'leaving a bill out takes it off the total (€25,801 − €240)')
  await pg.reload(); await pg.waitForSelector('.ny-wide'); await pg.waitForTimeout(600)
  ok(await val(pg, `Car insurance in ${plan}`) === '640.00' && (await pg.locator('.ny-out').count()) === 1, 'the changes are kept as a draft when the page is reloaded')

  /* use the plan */
  ok(await pg.getByRole('button', { name: `Use this plan for ${plan}` }).isEnabled(), 'the Use button is ready')
  await pg.getByRole('button', { name: `Use this plan for ${plan}` }).click(); await pg.waitForTimeout(300)
  const dlg = await text(pg, '[role=dialog]')
  ok(/set 5 budgets/.test(dlg) && /change 1 bill/.test(dlg) && /add 1 yearly bill \(Bank card\)/.test(dlg), 'it asks first and says exactly what it will do: ' + dlg.slice(0, 260))
  ok(s.log.length === 0, 'nothing is written before the question is answered: ' + JSON.stringify(s.log))
  await pg.getByRole('button', { name: `Use the plan for ${plan}` }).click(); await pg.waitForTimeout(900)
  const cat = s.log.filter(x => x.tb === 'categories' && x.m === 'PATCH'), bl = s.log.filter(x => x.tb === 'bills' && x.m === 'PATCH'), nb = s.log.filter(x => x.tb === 'bills' && x.m === 'POST')
  ok(JSON.stringify(cat.map(x => [x.q.replace('?id=eq.', ''), x.body.budget_cents]).sort()) === JSON.stringify([['e', 16000], ['f', 10000], ['g', 75000], ['h', 42000], ['t', 27000]].sort()), 'five budgets were updated, the two that did not move were not touched: ' + JSON.stringify(cat.map(x => [x.q, x.body])))
  ok(bl.length === 1 && bl[0].q.includes('b1') && JSON.stringify(bl[0].body) === JSON.stringify({ amount_cents: 64000 }), 'only the car insurance was changed: ' + JSON.stringify(bl.map(x => [x.q, x.body])))
  ok(nb.length === 1 && JSON.stringify(nb[0].body) === JSON.stringify({ name: 'Bank card', category_id: null, amount_cents: 3600, times_per_year: 1, due_month: 1, due_day: 5, family_id: 'f1' }), 'the annual fee became a new yearly bill: ' + JSON.stringify(nb.map(x => x.body)))
  ok(!s.log.some(x => x.tb === 'bills' && /b5/.test(x.q)), 'the bill that was left out was not touched')
  ok((await pg.locator('.ny .notice').count()) === 1 && /is in/.test(await text(pg, '.ny .notice')), 'it confirms: ' + (await text(pg, '.ny .notice')).slice(0, 80))
  ok(!s.errors.length, 'no console errors: ' + s.errors.join('|'))
  await s.b.close()

  /* ===== phone ===== */
  s = await open('/plan?tab=year'); pg = s.page; await pg.waitForSelector('.ny')
  ok(JSON.stringify(await pg.getByRole('tab').allInnerTexts()) === JSON.stringify(['Budgets', 'Bills', 'Year', 'Import']) && await pg.locator('.ny-wide').count() === 0, 'the phone has a Year tab, in the single column')
  ok(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no sideways scrolling')
  const order = await pg.locator('.ny > section h2').allInnerTexts()
  ok(order[0].startsWith('Your plan for') && order[1] === 'Yearly fees and bills' && order[2] === 'Everyday budgets', 'the summary first, then the fees, then the budgets: ' + order.join('|'))
  await pg.locator('.ny-pen[aria-label="Change Car insurance"]').click(); await pg.waitForSelector('[role=dialog]')
  ok((await text(pg, '[role=dialog]')).includes(`Car insurance in ${plan}`) && (await text(pg, '[role=dialog]')).includes('€51.67 a month to put aside'), 'one line opens in a sheet that shows what it means a month')
  await pg.getByLabel(`Amount for ${plan} (€)`).fill('640'); await pg.getByLabel('Due in').selectOption('4')
  ok((await text(pg, '.ny-effect')).includes('€53.33') && (await text(pg, '.ny-effect')).includes('€1.67 more'), 'the effect updates as you type: ' + await text(pg, '.ny-effect'))
  await pg.getByRole('button', { name: 'Save' }).click(); await pg.waitForTimeout(300)
  ok((await text(pg, '.ny')).includes('Changed by you') && (await text(pg, '[aria-labelledby="ny-fees"]')).includes('€1,801'), 'saving puts the new amount in the list and the total')
  await pg.locator('.ny-pen[aria-label="Change Groceries"]').click(); await pg.getByLabel('Budget a month (€)').fill('800'); await pg.getByRole('button', { name: 'Save' }).click(); await pg.waitForTimeout(300)
  ok((await text(pg, '[aria-labelledby="ny-bud"]')).includes('€800') && (await text(pg, '[aria-labelledby="ny-bud"]')).includes('The total goes from €2,000 to €2,050 a month'), 'a budget can be changed too, and the total follows')
  await pg.locator('.ny-pen[aria-label="Change Bank card"]').click(); await pg.getByRole('button', { name: `Leave this out of ${plan}` }).click(); await pg.waitForTimeout(300)
  ok(await pg.locator('.ny-out').count() === 1, 'a line can be left out from its sheet')
  await pg.locator('.ny-pen[aria-label="Change Bank card"]').click(); await pg.getByRole('button', { name: `Put back into ${plan}` }).click(); await pg.waitForTimeout(300)
  ok(await pg.locator('.ny-out').count() === 0, '… and put back')
  await pg.screenshot({ path: `${S}/ui/next-year-phone.png`, fullPage: true })
  ok(!s.errors.length, 'no console errors on the phone: ' + s.errors.join('|'))
  await s.b.close()

  /* ===== nothing to suggest, and a failed load ===== */
  s = await open('/plan?tab=year', { width: 1280, cats: [], summary: [], bills: [], payments: [], fees: [] }); pg = s.page; await pg.waitForTimeout(600)
  ok((await text(pg, 'main')).includes('Nothing to suggest yet'), 'with no data it says there is nothing to suggest yet, not an empty table')
  await s.b.close()
  s = await open('/plan?tab=year', { width: 1280, failSummary: true }); pg = s.page; await pg.waitForTimeout(600)
  ok((await text(pg, '.load-error')).includes('Could not load the year plan') && await pg.getByRole('button', { name: 'Try again' }).count() === 1, 'a failed load says so and offers Try again')
  await s.b.close()
})().catch(e => { results.push('CRASH ' + e.message); failed = true }).finally(() => { console.log(results.join('\n')); process.exit(failed ? 1 : 0) })
