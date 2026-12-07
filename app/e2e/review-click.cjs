const { chromium } = require('playwright')
const { withEt, flat, tagsOf } = require('./etshim.cjs')
const S = process.argv[2]
const SB = 'https://jqvdmqnipozgmhecooil.supabase.co', REF = 'jqvdmqnipozgmhecooil'
const now = new Date(), ym = o => new Date(now.getFullYear(), now.getMonth() + o, 1).toLocaleDateString('sv').slice(0, 7), Y = now.getFullYear()
const goYear = async pg => { await pg.locator('.periodbtn').click(); await pg.getByRole('button', { name: /^Whole year/ }).click() }
const P = { user_id: 'p1', family_id: 'f1', display_name: 'Mum', role: 'parent', username: 'mum' }
const KID = { user_id: 'k1', family_id: 'f1', display_name: 'Mia', role: 'child', username: 'mia' }
const C = (id, name, emoji = '•') => ({ id, name, emoji, budget_cents: 0, archived: false })
const B = (c, cents) => ({ ...c, budget_cents: cents })
const baseCats = [B(C('g', 'Groceries', '🛒'), 100000), B(C('t', 'Transport', '🚌'), 60000), B(C('k', 'Kids', '🧸'), 60000), B(C('e', 'Eating out', '🍕'), 30000), C('l', 'Leisure', '🎮')]
const tags = [{ id: 't1', name: 'Weekly shop', archived: false }, { id: 't2', name: 'Party', archived: false }]
const results = []; let failed = false
const ok = (c, m) => { results.push((c ? 'PASS' : 'FAIL') + ': ' + m); if (!c) failed = true }
const day = (m, d) => `${ym(m)}-${String(d).padStart(2, '0')}`
const prevDays = new Date(now.getFullYear(), now.getMonth(), 0).getDate()
const cut = Math.min(now.getDate(), prevDays) // last month counts up to this day

async function open(path, o = {}) {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: o.width ?? 390, height: 1500 } })
  const log = [], errors = []; const page = await ctx.newPage()
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/status of [45]\d\d|Failed to load resource/.test(m.text())) errors.push(m.text()) })
  const sess = { access_token: 'x.y.z', refresh_token: 'r', token_type: 'bearer', expires_in: 36000, expires_at: Math.floor(Date.now() / 1000) + 36000, user: { id: o.asKid ? 'k1' : 'p1', email: 'a@b.c', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: now.toISOString() } }
  await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [`sb-${REF}-auth-token`, JSON.stringify(sess)])
  const st = { expenses: [], cats: baseCats, summary: [], ...o }
  await page.route(SB + '/**', async route => {
    const rq = route.request(), u = new URL(rq.url()), p = u.pathname, m = rq.method()
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    const json = (x, s = 200) => route.fulfill({ status: s, contentType: 'application/json', headers: cors, body: JSON.stringify(x) })
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    if (p.startsWith('/rest/v1/rpc/')) {
      const n = p.split('/').pop(), body = rq.postData() ? JSON.parse(rq.postData()) : {}; log.push({ k: 'rpc', n, body })
      if (n === 'year_summary') return json(st.summary)
      if (n === 'year_summary_by_tag') return json(st.tagSummary || [])
      if (n === 'expenses_with_tags') {
        const need = body.tag_ids || []
        return json(st.expenses.filter(x => x.spent_on >= body.from_d && x.spent_on < body.to_d && (need.length ? need.every(t => tagsOf(x).includes(t)) : body.include_untagged && !tagsOf(x).length)))
      }
      if (n === 'tags_total') return json([{ total_cents: 249000, n: 38 }])
      return json(n === 'settle_allowance' ? 0 : [])
    }
    if (!p.startsWith('/rest/v1/')) return json({})
    const tb = p.split('/').pop(), single = (rq.headers()['accept'] || '').includes('vnd.pgrst.object')
    if (m !== 'GET') return json([])
    if (tb === 'expenses') {
      log.push({ k: 'GET', tb, q: u.search })
      let rows = st.expenses; for (const r of u.searchParams.getAll('spent_on')) { const [op, ...v] = r.split('.'); const val = v.join('.'); rows = rows.filter(x => op === 'gte' ? x.spent_on >= val : op === 'lt' ? x.spent_on < val : true) }
      const want = (u.searchParams.get('expense_tags.tag_id') || '').replace(/^in\.\(|\)$/g, '').split(',').filter(Boolean)
      if (want.length) rows = rows.filter(x => tagsOf(x).some(t => want.includes(t)))
      if (u.searchParams.get('expense_tags') === 'is.null') rows = rows.filter(x => !tagsOf(x).length)
      return json(withEt(rows))
    }
    if (tb === 'expense_tags') { const ids = (decodeURIComponent(u.search).match(/expense_id=in\.\(([^)]*)\)/) || [])[1]; const all = flat(st.expenses); return json(ids ? all.filter(r => ids.split(',').includes(r.expense_id)) : all) }
    const map = { categories: st.cats, members: [P, KID], bills: [], bill_payments: [], tags, goals: st.goals || [], goal_contributions: st.contribs || [] }
    let rows = map[tb] || []; const uid = u.searchParams.get('user_id'); if (tb === 'members' && uid) rows = rows.filter(r => 'eq.' + r.user_id === uid)
    return json(single ? (rows[0] ?? null) : rows)
  })
  await page.goto('http://localhost:5173' + path); await page.waitForTimeout(1100)
  return { b, page, log, errors, st }
}
const x = (id, cat, cents, spent_on, o = {}) => ({ id, family_id: 'f1', member_id: 'p1', category_id: cat, amount_cents: cents, note: id, spent_on, bill_id: null, monthly_fee: false, tag_id: null, ...o })
// This month (€2,260): Groceries 720 (540 weekly shop, 100 party, 80 untagged), Transport 480, Kids 410, Eating out 360, Leisure 290.
// Last month (same days): Groceries 660, Transport 515, Kids 370, Eating out 275, Leisure 310.
const data = () => [
  x('g1', 'g', 54000, day(0, 1), { tag_id: 't1' }), x('g2', 'g', 10000, day(0, 1), { tag_id: 't2' }), x('g3', 'g', 8000, day(0, 1)),
  x('t1', 't', 45000, day(0, 1)), x('t2', 't', 3000, day(0, 1), { bill_id: 'b1', monthly_fee: true }), // a monthly fee counts
  x('k1', 'k', 41000, day(0, 1)), x('e1', 'e', 36000, day(0, 1)), x('l1', 'l', 29000, day(0, 1)),
  x('yr', 't', 118000, day(0, 1), { bill_id: 'b2' }), // a yearly bill: kept apart
  x('og', 'g', 66000, day(-1, 1)), x('ot', 't', 51500, day(-1, 1)), x('ok', 'k', 37000, day(-1, 1)), x('oe', 'e', 27500, day(-1, 1)), x('ol', 'l', 31000, day(-1, 1)),
  x('twoago', 'g', 100000, day(-2, 1)), // the month before last: what a finished month is compared with
  x('late', 'g', 99900, day(-1, prevDays)), // the last day of last month: only counted when this month has got that far
]
const text = async (pg, sel) => (await pg.locator(sel).first().innerText()).replace(/\s+/g, ' ')
const heads = pg => pg.locator('main h2').allInnerTexts()

const extra = () => [...data(), x('g4', 'g', 5000, day(0, 2)), x('e2', 'e', 2500, day(0, 2))]

;(async () => {
  /* ===== wide: the bars view of the month ===== */
  let s = await open('/review', { expenses: extra(), width: 1280 }), pg = s.page
  await pg.waitForSelector('.bd-row')
  await pg.getByRole('button', { name: 'Bars' }).click()
  ok(await pg.locator('.bd-bar').count() === 1 && await pg.locator('.sbar-row').count() === 5, 'Bars shows the share bar and one bar per category')
  ok(await pg.locator('.bd-bar > button').count() === 5 && await pg.locator('.sbar-tick').count() === 4, 'each segment is a button, and the four categories with a budget have a tick (Leisure has none)')
  const cols = await pg.evaluate(() => { const r = [...document.querySelectorAll('.rv-grid > .card:not(.rv-day), .rv-grid > .rv-right')].map(e => e.getBoundingClientRect()); return r.map(b => [Math.round(b.x), Math.round(b.y), Math.round(b.width)]) })
  ok(cols.length === 2 && cols[1][0] > cols[0][0] + cols[0][2] - 2 && Math.abs(cols[0][1] - cols[1][1]) < 30, 'the list stays in the second column: ' + JSON.stringify(cols))
  ok(await pg.locator('.bd-seg.dim, .sbar-row.dim').count() === 0, 'nothing is dimmed until a category is picked')

  /* ===== clicking a bar opens that category's details ===== */
  await pg.locator('.sbar-row', { hasText: 'Transport' }).click()
  ok(await pg.locator('.bd-row[aria-expanded="true"]').count() === 1 && (await pg.locator('.bd-row[aria-expanded="true"]').innerText()).includes('Transport'), 'clicking the Transport bar opens the Transport row')
  ok(await pg.locator('.bd-panel').count() === 1, 'and its details panel')
  ok(await pg.locator('.sbar-row.on').count() === 1 && await pg.locator('.sbar-row.dim').count() === 4 && await pg.locator('.bd-seg.dim').count() === 4 && await pg.locator('.bd-seg.on').count() === 1, 'the picked category stays bright in both bars, the others dim')
  await pg.locator('.bd-bar > button[aria-label^="Kids"]').click()
  ok((await pg.locator('.bd-row[aria-expanded="true"]').innerText()).includes('Kids') && await pg.locator('.bd-panel').count() === 1, 'clicking a segment of the share bar switches to that category')
  await pg.locator('.sbar-row', { hasText: 'Kids' }).click()
  ok(await pg.locator('.bd-row[aria-expanded="true"]').count() === 0 && await pg.locator('.sbar-row.dim').count() === 0, 'clicking it again closes it and the dimming goes')
  await pg.locator('.bd-row', { hasText: 'Eating out' }).click()
  ok(await pg.locator('.sbar-row.on').count() === 1 && (await pg.locator('.sbar-row.on').innerText()).includes('Eating out'), 'opening a row in the list lights up its bar (it works both ways)')

  /* ===== pie ===== */
  await pg.getByRole('button', { name: 'Pie' }).click()
  ok(await pg.locator('path.pie-slice[role=button]').count() === 5, 'every pie slice is a button')
  await pg.locator('path.pie-slice[aria-label^="Groceries"]').click()
  ok((await pg.locator('.bd-row[aria-expanded="true"]').innerText()).includes('Groceries') && await pg.locator('.pie-slice.on').count() === 1, 'clicking a pie slice opens its category, and the slice is marked')
  await pg.locator('path.pie-slice[aria-label^="Groceries"]').focus(); await pg.keyboard.press('Enter')
  ok(await pg.locator('.bd-row[aria-expanded="true"]').count() === 0, 'Enter on a focused slice closes it again')

  /* ===== flow: a click picks the category whose parts the diagram opens up ===== */
  await pg.getByRole('button', { name: 'Flow' }).click()
  ok(await pg.locator('.flow-pickable').count() === 5, 'every flow node is a button')
  await pg.locator('.flow-pickable[aria-label^="Kids"]').click()
  ok(await pg.locator('.bd-row.picked').count() === 1 && (await pg.locator('.bd-row.picked').innerText()).includes('Kids'), 'clicking a flow node picks it in the list')

  /* ===== spending by day ===== */
  await pg.getByRole('button', { name: 'Pie' }).click()
  ok(await pg.locator('h2', { hasText: 'Spending by day' }).count() === 1 && await pg.locator('.daybar:not(.none)').count() === 2, 'Spending by day shows the two days that have spending (days 1 and 2)')
  ok((await text(pg, 'section:has(h2:text("Spending by day")) .row')).includes('Busiest day'), 'and names the busiest day')
  await pg.locator('.daybar:not(.none)').nth(1).click()
  ok(await pg.locator('.daybar.on').count() === 1 && (await pg.locator('section:has(h2:text("Spending by day"))').innerText()).includes('2 expenses'), 'a day can be picked: its expenses are listed (2 on day 2)')
  ok((await pg.locator('section:has(h2:text("Spending by day"))').innerText()).includes('€75.00'), 'with the day total €75.00')
  await pg.locator('.daybar.on').click()
  ok(await pg.locator('.daybar.on').count() === 0, 'tapping the day again clears it')
  ok(!(await pg.locator('section:has(h2:text("Spending by day"))').innerText()).includes('€1,180'), 'the yearly bill is not in the day chart')
  ok(s.errors.length === 0, 'no console errors: ' + s.errors.join(' | '))
  await s.b.close()

  /* ===== phone ===== */
  s = await open('/review', { expenses: extra() }); pg = s.page
  await pg.waitForSelector('.bd-row')
  await pg.getByRole('button', { name: 'Bars' }).click()
  ok(await pg.locator('.sbar-row').count() === 5 && await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'phone: the bars fit the screen')
  await pg.locator('.sbar-row', { hasText: 'Leisure' }).click()
  ok((await pg.locator('.bd-row[aria-expanded="true"]').innerText()).includes('Leisure'), 'phone: clicking a bar opens the category in the list below')
  ok(await pg.locator('h2', { hasText: 'Spending by day' }).count() === 1 && await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'phone: the day chart fits too')
  ok(s.errors.length === 0, 'phone: no console errors: ' + s.errors.join(' | '))
  await s.b.close()

  /* ===== Year: charts open the same details ===== */
  const summary = [
    { category_id: 'g', month: 1, total_cents: 90000, is_bill: false }, { category_id: 'g', month: 2, total_cents: 90000, is_bill: false },
    { category_id: 't', month: 1, total_cents: 40000, is_bill: false }, { category_id: 't', month: 3, total_cents: 118000, is_bill: true },
  ]
  s = await open('/review', { expenses: extra(), summary, width: 1280 }); pg = s.page
  await pg.waitForSelector('.bd-row'); await goYear(pg); await pg.waitForTimeout(600)
  await pg.getByRole('button', { name: 'Pie' }).click()
  ok(await pg.locator('path.pie-slice[role=button]').count() >= 2, 'Year: the pie slices are buttons')
  await pg.getByRole('button', { name: /Yearly bills/ }).first().click(); await pg.waitForTimeout(300)
  await pg.locator('path.pie-slice[aria-label^="Transport"]').click(); await pg.waitForTimeout(200)
  ok(await pg.locator('.bd-row[aria-expanded="true"]').count() === 1 && (await pg.locator('.bd-row[aria-expanded="true"]').innerText()).includes('Transport'), 'Year: clicking a slice opens what that category is made of')
  ok(s.errors.length === 0, 'Year: no console errors: ' + s.errors.join(' | '))
  await s.b.close()

  console.log(results.join('\n')); console.log(`\n${results.filter(r => r.startsWith('PASS')).length} passed, ${results.filter(r => r.startsWith('FAIL')).length} failed`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.log(results.join('\n')); console.error('CRASH', e); process.exit(1) })
