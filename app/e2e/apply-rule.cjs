const { chromium } = require('playwright')
const { withEt, flat } = require('./etshim.cjs')
const S = process.argv[2]
const SB = 'https://jqvdmqnipozgmhecooil.supabase.co', REF = 'jqvdmqnipozgmhecooil'
const now = new Date(), ym = o => new Date(now.getFullYear(), now.getMonth() + o, 1).toLocaleDateString('sv').slice(0, 7)
const P = { user_id: 'p1', family_id: 'f1', display_name: 'Mum', role: 'parent', username: 'mum' }
const cats = [{ id: 'g', name: 'Groceries', emoji: '🛒', budget_cents: 0, archived: false }, { id: 'e', name: 'Eating out', emoji: '🍕', budget_cents: 0, archived: false }, { id: 't', name: 'Transport', emoji: '🚌', budget_cents: 0, archived: false }, { id: 'f', name: 'Fun', emoji: '🎮', budget_cents: 0, archived: false }, { id: 'o', name: 'Other', emoji: '📦', budget_cents: 0, archived: false }]
const TAGS = [{ id: 't1', name: 'Sports', archived: false }]
const KID = { user_id: 'k1', family_id: 'f1', display_name: 'Mia', role: 'child', username: 'mia' }
const installDialogs = require('./lib/dialogs.cjs')
const results = []; let failed = false
const skipApply = async pg => { await pg.waitForTimeout(300); if (await pg.locator('.sheet h2:text-is("Apply this rule to earlier expenses?")').count()) await pg.locator('.sheet button.link:text-is("Cancel")').click() }
const ok = (c, m) => { results.push((c ? 'PASS' : 'FAIL') + ': ' + m); if (!c) failed = true }
const x = (id, cat, cents, spent_on, o = {}) => ({ id, family_id: 'f1', member_id: 'p1', category_id: cat, amount_cents: cents, note: id, spent_on, bill_id: null, monthly_fee: false, tag_id: null, annual_fee: false, edited_at: null, edited_by: null, receipt_path: null, created_at: spent_on + 'T10:00:00Z', ...o })

async function open(path, o = {}) {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 1500 } })
  const log = [], errors = []; const page = await ctx.newPage()
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/status of [45]\d\d|Failed to load resource/.test(m.text())) errors.push(m.text()) })
  await installDialogs(page)
  const sess = { access_token: 'x.y.z', refresh_token: 'r', token_type: 'bearer', expires_in: 36000, expires_at: Math.floor(Date.now() / 1000) + 36000, user: { id: o.asKid ? 'k1' : 'p1', email: 'a@b.c', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: now.toISOString() } }
  await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [`sb-${REF}-auth-token`, JSON.stringify(sess)])
  const st = { expenses: [], rules: [], ...o }
  await page.route(SB + '/**', async route => {
    const rq = route.request(), u = new URL(rq.url()), p = u.pathname, m = rq.method()
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    const json = (v, s = 200) => route.fulfill({ status: s, contentType: 'application/json', headers: cors, body: JSON.stringify(v) })
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    if (p.startsWith('/rest/v1/rpc/')) return json(p.endsWith('settle_allowance') ? 0 : [])
    if (!p.startsWith('/rest/v1/')) return json({})
    const tb = p.split('/').pop(), single = (rq.headers()['accept'] || '').includes('vnd.pgrst.object')
    if (tb === 'classification_rules') {
      if (m === 'GET') return json(st.rules)
      const body = rq.postData() ? JSON.parse(rq.postData()) : null; log.push({ k: m, tb, q: u.search, body })
      if (m === 'POST') {
        if (st.dupError) return json({ code: '23505', message: 'duplicate key' }, 409)
        st.rules.unshift({ id: 'r' + (st.rules.length + 1), min_cents: null, max_cents: null, tag_id: null, annual_fee: false, status: 'on', ...body }); return route.fulfill({ status: 201, headers: cors, body: '' })
      }
      const id = decodeURIComponent((u.search.match(/id=eq\.([^&]+)/) || [])[1] || '')
      if (m === 'PATCH') { const r = st.rules.find(x => x.id === id); if (r) Object.assign(r, body); return json(r ? [{ id }] : []) }
      if (m === 'DELETE') { const n = st.rules.length; st.rules = st.rules.filter(x => x.id !== id); return json(n !== st.rules.length ? [{ id }] : []) }
    }
    if (m === 'POST') { log.push({ k: 'POST', tb, body: JSON.parse(rq.postData()) }); return route.fulfill({ status: 201, headers: cors, body: '' }) }
    if (m === 'PATCH' || m === 'DELETE') { log.push({ k: m, tb, q: u.search, body: rq.postData() ? JSON.parse(rq.postData()) : null }); const ids = (decodeURIComponent(u.search).match(/id=in\.\(([^)]*)\)/) || [])[1]; return json(ids ? ids.split(',').map(id => ({ id })) : [{ id: 'ok' }]) }
    if (tb === 'expenses' && u.searchParams.get('category_id') === 'not.is.null') return json(st.history || [])
    if (tb === 'expenses') {
      let rows = st.expenses; if (u.searchParams.get('bill_id') === 'is.null') rows = rows.filter(e => !e.bill_id); for (const r of u.searchParams.getAll('spent_on')) { const [op, ...v] = r.split('.'); const val = v.join('.'); rows = rows.filter(e => op === 'gte' ? e.spent_on >= val : op === 'lt' ? e.spent_on < val : true) }
      return json(withEt([...rows].sort((a, c) => c.spent_on.localeCompare(a.spent_on))))
    }
    const map = { categories: cats, subcategories: st.subs || [], members: [P, KID], bills: [], bill_payments: [], tags: TAGS }
    let rows = map[tb] || []; const uid = u.searchParams.get('user_id'); if (tb === 'members' && uid) rows = rows.filter(r => 'eq.' + r.user_id === uid)
    return json(single ? (rows[0] ?? null) : rows)
  })
  await page.goto('http://localhost:5173' + path); await page.waitForTimeout(1100)
  return { b, page, log, errors, st }
}
const reqs = (s, k, tb = 'classification_rules') => s.log.filter(l => l.k === k && l.tb === tb)
const expPosts = s => s.log.filter(l => l.k === 'POST' && l.tb === 'expenses').flatMap(l => Array.isArray(l.body) ? l.body : [l.body])
const hist = (note, cat, n) => Array.from({ length: n }, () => ({ note, category_id: cat }))
const R = (id, pattern, category_id, o = {}) => ({ id, pattern, min_cents: null, max_cents: null, category_id, tag_id: null, annual_fee: false, status: 'on', ...o })
const ymd = new Date().toLocaleDateString('sv')
const ex = (id, cat) => ({ id, family_id: 'f1', member_id: 'p1', category_id: cat, amount_cents: 500, note: id, spent_on: ymd, bill_id: null, monthly_fee: false, tag_id: null, annual_fee: false })
const txt = (pg, sel) => pg.locator(sel).first().innerText().then(t => t.replace(/\s+/g, ' '))


const sx = (id, note, cat, o = {}) => ({ id, family_id: 'f1', member_id: 'p1', category_id: cat, subcategory_id: null, amount_cents: 3000, note, spent_on: ymd, bill_id: null, monthly_fee: false, tag_id: null, annual_fee: false, ...o })
const sheetTitle = 'Apply this rule to earlier expenses?'
const newRule = async (pg, pattern, chip) => {
  await pg.locator('button:has-text("New rule")').click(); await pg.waitForSelector('.sheet')
  await pg.fill('.sheet input[placeholder*="sportclub"]', pattern); await pg.locator(`.sheet .chip:has-text("${chip}")`).first().click()
}
;(async () => {
  const expenses = [sx('s1', 'Sportclub Amsterdam', 'o'), sx('s2', 'SPORTCLUB contributie', 'g', { amount_cents: 4500 }), sx('s3', 'Sportclub', 'f', { tag_id: 't1', tag_ids: ['t1'] }), sx('s4', 'Lidl', 'g'), sx('s5', 'Sportclub bill', 'o', { bill_id: 'b9' })]
  let s = await open('/plan?tab=rules', { expenses }), pg = s.page
  await newRule(pg, 'sportclub', 'Fun'); await pg.locator('.sheet .chip:has-text("#Sports")').click()
  await pg.click('.sheet button:text-is("Save rule")'); await pg.waitForSelector(`h2:text-is("${sheetTitle}")`)
  const t = (await pg.locator('.sheet').innerText()).replace(/\s+/g, ' ')
  ok(t.includes('2 earlier expenses match "sportclub"'), 'after saving a rule it offers the earlier expenses it matches: ' + t.slice(0, 120))
  const rows = await pg.locator('.applylist .tidy-row').allInnerTexts()
  ok(rows.length === 2 && rows.every(r => r.includes('adds #Sports')) && rows.some(r => r.includes('Other → Fun')) && rows.some(r => r.includes('Groceries → Fun')), 'two rows, each saying what would change: ' + JSON.stringify(rows.map(r => r.replace(/\n/g, ' | '))))
  ok(!rows.join().includes('Lidl') && !rows.join().includes('bill') && !t.includes('Sportclub bill'), 'an expense that does not match, one that already fits and a bill payment are not offered')
  ok(await pg.locator('.applylist input:checked').count() === 2 && await pg.getByRole('button', { name: 'Change 2 expenses' }).count() === 1, 'all are ticked to start with, and the button says how many')
  ok(reqs(s, 'PATCH', 'expenses').length === 0, 'nothing has changed yet')
  await pg.getByLabel(/Change SPORTCLUB contributie/).uncheck()
  ok(await pg.getByRole('button', { name: 'Change 1 expense' }).count() === 1, 'unticking one leaves 1')
  await pg.getByRole('button', { name: 'Select none' }).click()
  ok(await pg.getByRole('button', { name: /^Change 0/ }).isDisabled(), 'Select none disables the button')
  await pg.getByRole('button', { name: 'Select all' }).click(); await pg.getByLabel(/Change SPORTCLUB contributie/).uncheck()
  await pg.screenshot({ path: `${S}/ui/apply-rule.png`, fullPage: true })
  await pg.getByRole('button', { name: 'Change 1 expense' }).click(); await pg.waitForTimeout(600)
  const up = reqs(s, 'PATCH', 'expenses')
  ok(up.length === 1 && decodeURIComponent(up[0].q).includes('id=in.(s1)') && up[0].body.category_id === 'f' && up[0].body.subcategory_id === null && !('annual_fee' in up[0].body), 'only the ticked one is changed, in one request: ' + JSON.stringify(up[0]?.body))
  const tg = s.log.filter(l => l.k === 'POST' && l.tb === 'expense_tags').flatMap(l => l.body)
  ok(tg.length === 1 && tg[0].expense_id === 's1' && tg[0].tag_id === 't1', 'and the rule\'s tag is put on it')
  ok((await pg.locator('.sheet [role=status]').innerText()).includes('Changed 1 expense'), 'it says so, with an Undo')
  await pg.getByRole('button', { name: 'Undo this change' }).click(); await pg.waitForTimeout(600)
  const back = reqs(s, 'PATCH', 'expenses')[1]
  ok(back && decodeURIComponent(back.q).includes('id=in.(s1)') && back.body.category_id === 'o' && back.body.subcategory_id === null, 'Undo puts the category back: ' + JSON.stringify(back?.body))
  ok(reqs(s, 'DELETE', 'expense_tags').length === 1 && reqs(s, 'DELETE', 'expense_tags')[0].q.includes('tag_id=eq.t1'), 'and takes the tag off again')
  ok((await pg.locator('.sheet [role=status]').innerText()).includes('Put back'), 'it says it is put back')
  await pg.getByRole('button', { name: 'Done' }).click(); await pg.waitForTimeout(300)
  ok(await pg.locator('.sheet').count() === 0, 'Done closes it')
  ok(s.errors.length === 0, 'no page errors: ' + s.errors.join(' | '))
  await s.b.close()

  /* ===== not now, and a rule that changes nothing ===== */
  s = await open('/plan?tab=rules', { expenses }); pg = s.page
  await newRule(pg, 'sportclub', 'Fun'); await pg.click('.sheet button:text-is("Save rule")'); await pg.waitForSelector(`h2:text-is("${sheetTitle}")`)
  await pg.locator('.sheet button.link:text-is("Cancel")').click(); await pg.waitForTimeout(300)
  ok(await pg.locator('.sheet').count() === 0 && reqs(s, 'PATCH', 'expenses').length === 0 && reqs(s, 'POST').length === 1, 'Cancel leaves the expenses alone (the rule itself is saved)')
  await newRule(pg, 'nothing like this', 'Fun'); await pg.click('.sheet button:text-is("Save rule")'); await pg.waitForSelector(`h2:text-is("${sheetTitle}")`); await pg.waitForTimeout(400)
  ok((await pg.locator('.sheet').innerText()).includes('None of your earlier expenses would change'), 'a rule that matches nothing says so')
  await pg.getByRole('button', { name: 'OK' }).click(); await pg.waitForTimeout(200)
  ok(await pg.locator('.sheet').count() === 0, 'and closes with OK')
  await s.b.close()

  /* ===== a rule made from "Learned from you" also offers it; an annual fee rule marks them ===== */
  s = await open('/plan?tab=rules', { expenses: [sx('a1', 'Gym Utrecht', 'o'), sx('a2', 'Gym Utrecht', 'f', { annual_fee: true })], history: [...hist('Gym Utrecht', 'f', 4)] }); pg = s.page
  await pg.locator('section:has(h2:text-is("Learned from you")) button:has-text("Make a rule")').first().click(); await pg.waitForSelector(`h2:text-is("${sheetTitle}")`)
  ok((await pg.locator('.applylist').innerText()).includes('Gym Utrecht') && await pg.locator('.applylist .tidy-row').count() === 1, 'Make a rule offers its earlier expenses too (only the one that is not already in Fun)')
  await pg.locator('.sheet button.link:text-is("Cancel")').click()
  await newRule(pg, 'gym', 'Fun'); await pg.locator('.sheet label.annual-opt input').check(); await pg.click('.sheet button:text-is("Save rule")'); await pg.waitForSelector(`h2:text-is("${sheetTitle}")`)
  ok((await pg.locator('.applylist').innerText()).includes('becomes an annual fee'), 'a rule that says annual fee shows it in the row')
  await pg.getByRole('button', { name: /^Change \d+ expense/ }).click(); await pg.waitForTimeout(500)
  ok(reqs(s, 'PATCH', 'expenses').some(r => r.body.annual_fee === true), 'and sets it when applied')
  await s.b.close()
  console.log(results.join('\n')); console.log(`\n${results.filter(r => r.startsWith('PASS')).length} passed, ${results.filter(r => r.startsWith('FAIL')).length} failed`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.log(results.join('\n')); console.error('CRASH', e); process.exit(1) })
