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
  page.on('pageerror', e => errors.push(e.message)); page.on('console', async m => { if (m.type() === 'error' && !/status of [45]\d\d|Failed to load resource/.test(m.text())) errors.push(m.text() + ' ' + (await Promise.all(m.args().map(a => a.jsonValue().catch(() => '')))).slice(1).join(' ').replace(/\s+/g, ' ').slice(0, 400)) })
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
      const wantFee = u.searchParams.get('annual_fee') === 'eq.true'
      log.push({ k: 'GET', tb, q: u.search })
      let rows = st.expenses; for (const r of u.searchParams.getAll('spent_on')) { const [op, ...v] = r.split('.'); const val = v.join('.'); rows = rows.filter(x => op === 'gte' ? x.spent_on >= val : op === 'lt' ? x.spent_on < val : true) }
      const want = (u.searchParams.get('expense_tags.tag_id') || '').replace(/^in\.\(|\)$/g, '').split(',').filter(Boolean)
      if (want.length) rows = rows.filter(x => tagsOf(x).some(t => want.includes(t)))
      if (u.searchParams.get('expense_tags') === 'is.null') rows = rows.filter(x => !tagsOf(x).length)
      if (wantFee) rows = rows.filter(x => x.annual_fee); return json(withEt(rows))
    }
    if (tb === 'expense_tags') { const ids = (decodeURIComponent(u.search).match(/expense_id=in\.\(([^)]*)\)/) || [])[1]; const all = flat(st.expenses); return json(ids ? all.filter(r => ids.split(',').includes(r.expense_id)) : all) }
    const map = { categories: st.cats, members: [P, KID], bills: st.bills || [], bill_payments: [], tags, goals: st.goals || [], goal_contributions: st.contribs || [] }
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

const eur = c => '€' + (c / 100).toLocaleString('en-IE', { maximumFractionDigits: 0 })
const bill = (id, name, cents, times, month) => ({ id, name, category_id: 't', amount_cents: cents, times_per_year: times, due_month: month, due_day: 10, archived: false, created_at: '2020-01-01T00:00:00Z', tag_id: null, subcategory_id: null })
const inTwo = ((now.getMonth() + 2) % 12) + 1 // a yearly bill due two months from now: inside the twelve months the Year tab shows
const bills = [bill('b1', 'Car insurance', 62000, 1, inTwo), bill('b2', 'Streaming', 1299, 12, 1)]
const box = async (pg, sel) => pg.locator(sel).first().boundingBox()
const lastThrough = 213000 + (cut >= prevDays ? 99900 : 0)

;(async () => {
  /* ===== Home, wide ===== */
  let s = await open('/', { expenses: data(), bills, width: 1280 }), pg = s.page
  await pg.waitForSelector('.tile')
  ok(await pg.locator('.home-pie svg.pie').isVisible() && await pg.locator('.band-compare').count() === 0, 'wide Home: the pie of the split is its own card on the right, and the old comparison block is gone')
  ok(await pg.locator('.home-pie .pie-slice').count() === 5 && (await pg.locator('.home-pie .pie-pct').allTextContents()).join() === '31.9%,21.2%,18.2%,15.9%,12.8%', 'the pie has the five categories with their shares')
  ok(!(await pg.locator('.home-band').innerText()).includes('About a day\n') && await pg.locator('.band-days').count() === 0, 'Days left and About a day are gone from the band')
  ok(!(await text(pg, '.stepper')).includes('This month') && (await text(pg, '.periodbtn')) === new Date().toLocaleDateString('en-IE', { month: 'long', year: 'numeric' }) + ' ▾', 'the stepper shows the month name on a picker button, not "This month"')
  await pg.locator('.periodbtn').click()
  ok(await pg.getByRole('heading', { name: 'Choose the month' }).count() === 1 && await pg.getByRole('button', { name: /^Whole year/ }).count() === 0 && await pg.locator('.periodgrid button').count() === 12, 'the picker lists twelve months and has no Whole year button')
  const before = s.log.filter(l => l.k === 'GET' && l.tb === 'expenses').length
  await pg.getByRole('button', { name: /^(January|February|March|April|May|June|July|August|September|October|November|December) / }).first().isDisabled()
  const prevName = new Date(now.getFullYear(), now.getMonth() - 1, 1).toLocaleDateString('en-IE', { month: 'long', year: 'numeric' })
  await pg.getByRole('button', { name: prevName }).click(); await pg.waitForTimeout(700)
  ok((await text(pg, '.periodbtn')).startsWith(prevName) && s.log.filter(l => l.k === 'GET' && l.tb === 'expenses').length > before, 'choosing last month in the picker loads that month')
  ok((await text(pg, '.home-band')).includes('Left of the budget in ' + prevName) && (await pg.locator('.home-pie svg.pie').getAttribute('aria-label')).includes(prevName), 'the band and the pie follow the chosen month')
  await pg.getByRole('button', { name: 'Next month' }).click(); await pg.waitForTimeout(500)
  ok((await text(pg, '.home-band')).includes('Left to spend this month'), 'the arrows still step (back to this month)')
  const band = await box(pg, '.home-band'), tiles = await box(pg, '.home-tiles'), recent = await box(pg, '.home-recent'), pie = await box(pg, '.home-pie'), head = await box(pg, '.home-head')
  ok(band.x === tiles.x && tiles.y > band.y && tiles.x < recent.x && pie.x === recent.x && pie.y < recent.y && band.width > 600 && band.width < 800 && pie.width > 360 && pie.width < 400, `left to spend and the tiles share the main column; the pie and Recent share the 380 px column: ${JSON.stringify([band, tiles, pie, recent].map(b => [Math.round(b.x), Math.round(b.y), Math.round(b.width)]))}`)
  ok((await text(pg, '.home-head')).includes('Our month') && (await text(pg, '.home-head')).includes('Add expense') && head.width > 1000, 'the title, the month and the Add expense button share the header row')
  const tileXs = new Set((await pg.locator('.tile').evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().left)))))
  ok(tileXs.size === 3, `tiles are three across: ${[...tileXs]}`)
  ok(await pg.locator('.tile').first().evaluate(e => getComputedStyle(e).borderTopWidth) === '4px', 'each tile has a coloured top edge')
  const tabs = await box(pg, '.tabs'), hdr = await box(pg, 'header.topbar'), fab = await box(pg, '.add-wide')
  ok(await pg.locator('.fab').evaluate(e => getComputedStyle(e).display) === 'none', 'the round Add expense button is replaced by the one in the header')
  ok(tabs.y < 70 && hdr.width > 1200 && tabs.x > 40 && tabs.x < 140 && fab.x + fab.width <= 1121 + (1280 - 1120) / 2 + 1, `on a wide screen the navigation is a top bar, in line with the content (tabs at y ${Math.round(tabs.y)}, x ${Math.round(tabs.x)}), the add button stays within it`)
  const iconsHidden = await pg.locator('header.topbar .tabs svg').evaluateAll(els => els.every(e => getComputedStyle(e).display === 'none'))
  const order = await pg.evaluate(() => [...document.querySelectorAll('header.topbar > *')].map(e => e.className.split(' ')[0] || e.tagName.toLowerCase()).join(','))
  ok(iconsHidden && await pg.locator('header.topbar .header-family').evaluateAll(els => els.every(e => getComputedStyle(e).display === 'none')), 'the top bar is words only and has no family name')
  const bx = async sel => (await pg.locator(sel).first().boundingBox()).x
  ok(await bx('header.topbar .tabs') < await bx('header.topbar .header-search') && await bx('header.topbar .header-search') < await bx('header.topbar .usermenu'), 'order in the top bar: links, search, then the name menu last (' + order + ')')
  await pg.screenshot({ path: `${S}/ui/wide-home.png` })
  await s.b.close()

  /* ===== Home, phone ===== */
  s = await open('/', { expenses: data(), bills }); pg = s.page; await pg.waitForSelector('.tile')
  ok(await pg.locator('.home-pie').count() === 0 && await pg.locator('.band-compare').count() === 0 && !(await pg.locator('.add-wide').isVisible()) && await pg.locator('.fab').isVisible(), 'phone Home: no pie card, and the round Add expense button stays')
  ok(await pg.locator('.periodbtn').isVisible(), 'phone Home: the month picker button shows')
  ok(await pg.locator('.home-wide').evaluate(e => getComputedStyle(e).display) === 'contents', 'the wide wrapper disappears on a phone')
  const ptabs = await box(pg, '.tabs')
  ok(ptabs.width > 385 && (await pg.locator('.tile').evaluateAll(els => new Set(els.map(e => Math.round(e.getBoundingClientRect().left))).size)) === 1, 'tab bar is full width and the categories are one list')
  ok(!s.errors.length, 'no console errors: ' + s.errors.join('|'))
  await s.b.close()

  /* ===== Plan, wide ===== */
  s = await open('/plan', { expenses: data(), bills, width: 1280 }); pg = s.page; await pg.waitForSelector('.plan-banner')
  ok(JSON.stringify(await pg.getByRole('tab').allInnerTexts()) === JSON.stringify(['Budgets and bills', 'Year', 'Import']), 'wide Plan tabs: Budgets and bills, Year, Import')
  const banner = await text(pg, '.plan-banner')
  ok(banner.includes('€2,500.00') && banner.includes('€51.67') && banner.includes('€2,551.67'), 'the summary adds the budgets and the put-aside bills: ' + banner)
  const bud = await box(pg, '.plan-col:nth-child(1) .catblock'), bl = await box(pg, '.plan-col:nth-child(2) .bill')
  ok(bud && bl && bl.x > bud.x + 300, 'Budgets on the left, Bills on the right')
  await pg.screenshot({ path: `${S}/ui/wide-plan.png`, fullPage: true })

  await pg.getByRole('tab', { name: 'Year' }).click(); await pg.waitForSelector('.py-col')
  ok(await pg.locator('.py-col').count() === 12, 'Year: twelve month columns')
  const heavy = await pg.locator('.py-col[aria-label*="Car insurance"]').getAttribute('aria-label')
  ok(/€3,120/.test(heavy) && /€620/.test(heavy), 'the month the car insurance falls due carries it: ' + heavy)
  const yt = await pg.locator('.ny-nums').first().innerText()
  ok(yt.includes('€30,620'), 'the year plan adds the budgets (€30,000) and the yearly bill (€620): ' + yt.replace(/\s+/g, ' '))
  ok(/Heaviest:/.test(await pg.locator('main').innerText()), 'it names the heaviest month')
  await pg.screenshot({ path: `${S}/ui/wide-plan-year.png`, fullPage: true })

  /* the import table */
  await s.b.close(); s = await open('/plan?tab=import', { expenses: [], bills, width: 1280 }); pg = s.page // no past imports: the stub returns every expense for that query
  const csv = `Date,Description,Amount\n${[1, 2, 3].map(d => `0${d}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()},Shop ${d},-${10 * d}.00`).join('\n')}\n`
  await pg.locator('input[type=file]').setInputFiles({ name: 'bank.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
  await pg.waitForSelector('.imp-wide')
  ok(await pg.locator('.imp-trow:not(.imp-thead)').count() === 3, 'the import is a table with one line per row')
  const sum = await text(pg, '.imp-aside')
  ok(/Will be imported 3/.test(sum) && sum.includes('€60.00'), 'the summary sits beside it: ' + sum)
  const t = await box(pg, '.imp-table'), a = await box(pg, '.imp-aside')
  ok(a.x > t.x + t.width - 5, 'the summary column is to the right of the table')
  await pg.locator('.imp-trow:not(.imp-thead) input[type=checkbox]').first().uncheck()
  ok(/Will be imported 2/.test(await text(pg, '.imp-aside')), 'unticking a row updates the summary')
  await pg.screenshot({ path: `${S}/ui/wide-import.png`, fullPage: true })
  ok(!s.errors.length, 'no console errors: ' + s.errors.join('|'))
  await s.b.close()

  /* ===== Plan, phone ===== */
  s = await open('/plan', { expenses: data(), bills }); pg = s.page; await pg.waitForSelector('.seg')
  ok(JSON.stringify(await pg.getByRole('tab').allInnerTexts()) === JSON.stringify(['Budgets', 'Bills', 'Year', 'Import']), 'phone Plan has four tabs, Year among them')
  ok(!(await pg.locator('.plan-banner').isVisible()) && (await text(pg, 'main')).includes('Your plan'), 'phone Plan keeps its own "Your plan" card, no banner')
  await pg.goto('http://localhost:5173/plan?tab=year'); await pg.waitForTimeout(800)
  ok(await pg.locator('.ny').count() === 1 && await pg.locator('.ny-wide').count() === 0 && await pg.locator('.py-col').count() === 12, 'a Year address on a phone shows the Year plan in one column')
  await s.b.close()

  /* ===== category page, wide ===== */
  s = await open(`/review?category=g&month=${ym(0)}`, { expenses: data().concat([x('g4', 'g', 5000, day(0, 2))]), bills, width: 1280 }); pg = s.page
  await pg.waitForSelector('.daybars')
  ok(await pg.locator('.cat-days').isVisible() && await pg.locator('.daybar:not(.none)').count() === 2, 'wide category page: a day chart with one bar for each day that has spending')
  const top = await box(pg, '.cat-sum'), days = await box(pg, '.cat-days')
  ok(days.x > top.x + top.width - 5 && Math.abs(days.y - top.y) < 120, 'the summary sits beside the chart')
  ok(/Busiest day/.test(await text(pg, '.cat-days [role=status]')) && /€720\.00/.test(await text(pg, '.cat-days [role=status]')), 'it names the busiest day: ' + await text(pg, '.cat-days [role=status]'))
  await pg.locator('.daybar:not(.none)').nth(1).click()
  ok(/1 of 4 expenses shown/.test(await text(pg, '.cat-list')), 'tapping a day lists only that day: ' + (await text(pg, '.cat-list')).slice(0, 90))
  await pg.getByRole('button', { name: 'Show the whole month' }).click()
  ok(!/expenses shown/.test(await text(pg, '.cat-list')), 'Show the whole month lets go of the day')
  ok(!s.errors.length, 'category page: no console errors: ' + s.errors.join('|'))
  await pg.screenshot({ path: `${S}/ui/wide-category.png`, fullPage: true })
  await s.b.close()
  s = await open(`/review?category=g&month=${ym(0)}`, { expenses: data(), bills }); pg = s.page; await pg.waitForSelector('.cat-sum')
  ok(!(await pg.locator('.cat-days').isVisible()), 'phone category page: no day chart')
  await s.b.close()

  /* the phone import list is unchanged */
  s = await open('/plan?tab=import', { expenses: [], bills }); pg = s.page; await pg.waitForSelector('input[type=file]', { state: 'attached' })
  await pg.locator('input[type=file]').setInputFiles({ name: 'bank.csv', mimeType: 'text/csv', buffer: Buffer.from(`Date,Description,Amount\n01/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()},Shop 1,-10.00\n`) })
  await pg.waitForSelector('.imp-row')
  ok(await pg.locator('.imp-row').count() === 1 && await pg.locator('.imp-wide').count() === 0, 'phone import keeps the card list')
  ok(!s.errors.length, 'phone import: no console errors: ' + s.errors.join('|'))
  await s.b.close()

  console.log(results.join('\n')); process.exit(failed ? 1 : 0)
})()
