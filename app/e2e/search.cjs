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
const text = async (pg, sel) => (await pg.locator(sel).first().innerText()).replace(/\s+/g, ' ')

const n = (id, note, cents, spent_on, o = {}) => x(id, 'g', cents, spent_on, { note, ...o })
const data = () => [
  n('a1', 'Lidl Dublin', 4875, day(0, 1)), n('a2', 'Lidl Dublin', 1200, day(0, 1)), n('a3', 'Café Zürich', 450, day(0, 1)),
  n('a4', 'Aldi', 3000, day(0, 1)), n('a5', 'Lidl yearly card', 9000, day(0, 1), { annual_fee: true }),
  n('b1', 'Lidl Cork', 6420, day(-1, 2)), n('b2', 'Lidl Cork', 2780, day(-1, 3)), n('b3', 'Bakery', 500, day(-1, 3)),
  n('c1', 'Lidl Dublin', 3500, day(-3, 4)),
]
const rowsOf = pg => pg.locator('.home-recent .row.item')

;(async () => {
  /* ===== Home: the magnifier next to the title ===== */
  let s = await open('/', { expenses: data(), width: 1280 }), pg = s.page
  await pg.waitForSelector('.home-recent .row.item')
  ok(await pg.locator('.home-recent .titlerow h2').innerText() === 'Latest expenses' && await pg.locator('.home-recent .titlerow .searchbtn').count() === 1, 'Home: a magnifier button sits next to the title')
  ok(await pg.locator('.home-recent .searchbox').count() === 0, 'Home: the box is closed at first')
  const before = await rowsOf(pg).count()
  await pg.locator('.home-recent .searchbtn').click()
  ok(await pg.locator('.home-recent .searchbox input').evaluate(e => e === document.activeElement), 'Home: clicking opens the box and focuses it')
  ok(await pg.locator('.home-recent .titlerow h2').innerText() === 'Latest expenses', 'Home: the title stays next to the box')
  await pg.locator('.home-recent .searchbox input').fill('lidl'); await pg.waitForTimeout(700)
  ok(await rowsOf(pg).count() === 3 + 0 && (await rowsOf(pg).allInnerTexts()).every(t => /Lidl/.test(t)), 'Home: typing "lidl" keeps only Lidl expenses of the month (' + await rowsOf(pg).count() + ')')
  ok((await text(pg, '.home-recent .searchinfo')).includes('3 expenses'), 'Home: the count line says how many match: ' + await text(pg, '.home-recent .searchinfo'))
  ok(await pg.locator('.home-recent .searchall').count() === 1 && (await pg.locator('.home-recent .searchall').innerText()).includes('Search all months for “lidl”'), 'Home: a link offers to search all months')
  ok(!s.log.some(l => l.k === 'GET' && /note|ilike/.test(l.q || '')), 'Home: searching asks the database for nothing extra (it filters the month on screen)')
  await pg.locator('.home-recent .searchbox input').fill('>20'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(150)
  ok(await rowsOf(pg).count() === 3 && !(await rowsOf(pg).allInnerTexts()).some(t => /Café/.test(t)), 'Home: ">20" keeps expenses over €20, at once on Enter')
  await pg.locator('.home-recent .searchbox input').fill('10-15'); await pg.waitForTimeout(700)
  ok(await rowsOf(pg).count() === 1 && (await rowsOf(pg).first().innerText()).includes('€12.00'), 'Home: "10-15" is a range in euros')
  await pg.locator('.home-recent .searchbox input').fill('cafe'); await pg.waitForTimeout(700)
  ok(await rowsOf(pg).count() === 1, 'Home: accents and case are ignored ("cafe" finds Café)')
  await pg.locator('.home-recent .searchbox input').fill('nothing here'); await pg.waitForTimeout(700)
  ok((await pg.locator('.home-recent').innerText()).includes('Nothing matches “nothing here” this month'), 'Home: an empty result says so')
  await pg.locator('.home-recent .searchinfo .link').click(); await pg.waitForTimeout(200)
  ok(await pg.locator('.home-recent .searchbox').count() === 0 && await rowsOf(pg).count() === before, 'Home: Clear closes the box and brings everything back')
  await pg.locator('.home-recent .searchbtn').click(); await pg.locator('.home-recent .searchbox input').fill('aldi'); await pg.waitForTimeout(700)
  await pg.getByRole('button', { name: 'Close search' }).click(); await pg.waitForTimeout(200)
  ok(await rowsOf(pg).count() === before, 'Home: ✕ closes the box and clears the filter')
  await pg.locator('.home-recent .searchbtn').click(); await pg.locator('.home-recent .searchbox input').fill('lidl'); await pg.waitForTimeout(700)
  await pg.locator('.home-recent .searchall').click(); await pg.waitForTimeout(1200)
  ok(pg.url().includes('/search?q=lidl'), 'Home: the link opens the all-months search with the words')
  ok(s.errors.length === 0, 'Home: no console errors: ' + s.errors.join(' | '))

  /* ===== All months ===== */
  ok(await pg.locator('.searchpage .searchbox input').inputValue() === 'lidl', 'All months: the box starts with the words')
  const groups = await pg.locator('.searchgroup').allInnerTexts()
  ok(groups.length === 3, 'All months: three months match (' + groups.length + ')')
  ok(groups[0].includes('€60.75') && groups[0].includes('2 expenses'), 'All months: the newest month shows its count and total: ' + groups[0].replace(/\s+/g, ' '))
  ok(!(await pg.locator('.searchpage').innerText()).includes('Lidl yearly card'), 'All months: annual fees are left out at first')
  await pg.getByRole('button', { name: 'Include yearly bills' }).click(); await pg.waitForTimeout(200)
  ok((await pg.locator('.searchpage').innerText()).includes('Lidl yearly card'), 'All months: "Include yearly bills" brings them back')
  await pg.getByRole('button', { name: 'Include yearly bills' }).click()
  ok(await pg.locator('.searchpage mark').count() >= 3, 'All months: the matching text is marked')
  ok((await text(pg, '.searchsum')).includes('3 months') && (await text(pg, '.searchsum')).includes('€'), 'All months: the summary shows months, expenses and the total: ' + await text(pg, '.searchsum'))
  await pg.locator('.searchgroup').nth(1).click(); await pg.waitForTimeout(150)
  ok(await pg.locator('.searchgroup').nth(1).getAttribute('aria-expanded') === 'false', 'All months: a month folds away')
  await pg.locator('.searchpage .searchbox input').fill('>60'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(200)
  ok(await pg.locator('.searchgroup').count() === 1 && (await pg.locator('.searchpage').innerText()).includes('€64.20'), 'All months: ">60" finds the one big Lidl in another month')
  ok(pg.url().includes('q=%3E60') || pg.url().includes('q=>60'), 'All months: the address follows the search')
  await pg.locator('.searchpage .searchbox input').fill(''); await pg.keyboard.press('Enter'); await pg.waitForTimeout(200)
  ok((await pg.locator('.searchpage').innerText()).includes('Type something to search every month'), 'All months: an empty search asks you to type something')
  await pg.locator('.searchpage .searchbox input').fill('lidl'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(200)
  await pg.getByRole('link', { name: /Close/ }).click(); await pg.waitForTimeout(500)
  ok(pg.url().replace(/\/$/, '').endsWith(':5173'), 'All months: Close goes back Home')
  await pg.getByRole('link', { name: 'Search all months' }).click(); await pg.waitForTimeout(800)
  ok(pg.url().endsWith('/search'), 'The header magnifier opens the all-months search')
  ok(s.errors.length === 0, 'All months: no console errors: ' + s.errors.join(' | '))
  await s.b.close()

  /* ===== Home: a past month, and the filter staying when months change ===== */
  s = await open('/', { expenses: data(), width: 1280 }); pg = s.page
  await pg.waitForSelector('.home-recent .row.item')
  await pg.locator('.home-recent .searchbtn').click(); await pg.locator('.home-recent .searchbox input').fill('lidl'); await pg.waitForTimeout(700)
  await pg.locator('.periodbtn').click(); await pg.getByRole('button', { name: new RegExp(new Date(now.getFullYear(), now.getMonth() - 1, 1).toLocaleDateString('en-IE', { month: 'long' })) }).first().click(); await pg.waitForTimeout(900)
  ok(await pg.locator('.home-recent .titlerow h2').innerText() === 'Expenses' && await pg.locator('.home-recent .searchbox input').inputValue() === 'lidl', 'Past month: the title reads Expenses and the search stays on')
  await s.b.close()

  /* ===== Review month ===== */
  s = await open('/review', { expenses: data(), width: 1280 }); pg = s.page
  await pg.waitForSelector('.bd-row')
  ok(await pg.locator('.tagrow .searchbtn').count() === 1, 'Review: the magnifier sits at the end of the tag row')
  const total0 = await text(pg, '.rv-main .big')
  await pg.locator('.tagrow .searchbtn').click(); await pg.locator('.tagrow .searchbox input').fill('lidl'); await pg.waitForTimeout(800)
  ok(await text(pg, '.rv-main .big') !== total0, 'Review: the total follows the search (' + total0 + ' → ' + await text(pg, '.rv-main .big') + ')')
  ok(/matching “lidl”/.test(await text(pg, '.rv-main')), 'Review: the caption says what is matched')
  ok((await text(pg, '.searchinfo')).includes('Budgets are hidden'), 'Review: the info line says budgets are hidden: ' + await text(pg, '.searchinfo'))
  await pg.locator('.tagrow .searchbox input').fill('>40'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(300)
  ok((await text(pg, '.rv-main .big')).includes('48.75'), 'Review: ">40" leaves only the €48.75 expense: ' + await text(pg, '.rv-main .big'))
  await pg.getByRole('button', { name: 'Close search' }).click(); await pg.waitForTimeout(400)
  ok(await text(pg, '.rv-main .big') === total0, 'Review: closing the box brings the total back')
  ok(s.errors.length === 0, 'Review: no console errors: ' + s.errors.join(' | '))
  await s.b.close()

  /* ===== Phone ===== */
  s = await open('/', { expenses: data(), width: 390 }); pg = s.page
  await pg.waitForSelector('.home-recent .row.item')
  await pg.locator('.home-recent .searchbtn').click(); await pg.locator('.home-recent .searchbox input').fill('lidl'); await pg.waitForTimeout(700)
  ok(await rowsOf(pg).count() === 3, 'Phone: search works'); ok(await pg.evaluate(() => { const r = document.querySelector('.home-recent .searchbox').getBoundingClientRect(); return r.left >= 0 && r.right <= window.innerWidth }), 'Phone: the search box fits the screen')
  ok(s.errors.length === 0, 'Phone: no console errors: ' + s.errors.join(' | '))
  await s.b.close()

  /* ===== A child ===== */
  s = await open('/', { expenses: data().map(e => ({ ...e, member_id: 'k1' })), width: 390, asKid: true }); pg = s.page
  await pg.waitForSelector('.home-recent .row.item')
  await pg.locator('.home-recent .searchbtn').click(); await pg.locator('.home-recent .searchbox input').fill('aldi'); await pg.waitForTimeout(700)
  ok(await rowsOf(pg).count() === 1, 'Child: can search their own expenses')
  ok(s.errors.length === 0, 'Child: no console errors: ' + s.errors.join(' | '))
  await s.b.close()

  console.log(results.join('\n')); console.log(`\n${results.filter(r => r.startsWith('PASS')).length} passed, ${results.filter(r => r.startsWith('FAIL')).length} failed`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.log(results.join('\n')); console.error('CRASH', e); process.exit(1) })
