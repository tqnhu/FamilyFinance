const { chromium } = require('playwright')
const { withEt, flat, tagsOf } = require('./etshim.cjs')
const S = process.argv[2]
const SB = 'https://jqvdmqnipozgmhecooil.supabase.co', REF = 'jqvdmqnipozgmhecooil'
const now = new Date(), ym = o => new Date(now.getFullYear(), now.getMonth() + o, 1).toLocaleDateString('sv').slice(0, 7), Y = now.getFullYear()
const P = { user_id: 'p1', family_id: 'f1', display_name: 'Mum', role: 'parent', username: 'mum' }
const KID = { user_id: 'k1', family_id: 'f1', display_name: 'Mia', role: 'child', username: 'mia' }
const cats = [{ id: 'g', name: 'Groceries', emoji: '🛒', budget_cents: 0, archived: false }, { id: 'h', name: 'Home & bills', emoji: '🏠', budget_cents: 0, archived: false }]
const baseTags = [{ id: 't1', name: 'Vietnam trip', archived: false }, { id: 't2', name: 'Kitchen', archived: false }, { id: 't3', name: 'Old project', archived: true }]
const results = []; let failed = false
const ok = (c, m) => { results.push((c ? 'PASS' : 'FAIL') + ': ' + m); if (!c) failed = true }
const exp = (id, o = {}) => ({ id, family_id: 'f1', member_id: 'p1', category_id: 'g', amount_cents: 1250, note: 'weekly shop', spent_on: `${ym(0)}-03`, bill_id: null, monthly_fee: false, tag_id: null, edited_at: null, edited_by: null, receipt_path: null, ...o })

async function open(path, o = {}) {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 1300 } })
  const log = [], errors = [], dialogs = []; const page = await ctx.newPage()
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/status of [45]\d\d|Failed to load resource/.test(m.text())) errors.push(m.text()) })
  page.on('dialog', async d => { dialogs.push({ type: d.type(), msg: d.message() }); if (d.type() === 'prompt') await d.accept(o.promptAnswer ?? d.defaultValue()); else await d.accept() })
  const sess = { access_token: 'x.y.z', refresh_token: 'r', token_type: 'bearer', expires_in: 36000, expires_at: Math.floor(Date.now() / 1000) + 36000, user: { id: (o.asKid ? 'k1' : 'p1'), email: 'a@b.c', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: now.toISOString() } }
  await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [`sb-${REF}-auth-token`, JSON.stringify(sess)])
  const st = { tags: baseTags.map(t => ({ ...t })), expenses: [], totals: [], months: [], detail: [], bills: [], patchError: null, newTagId: 'tag-new', ...o }
  await page.route(SB + '/**', async route => {
    const rq = route.request(), u = new URL(rq.url()), p = u.pathname, m = rq.method()
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    const json = (x, s = 200) => route.fulfill({ status: s, contentType: 'application/json', headers: cors, body: JSON.stringify(x) })
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    if (p.startsWith('/rest/v1/rpc/')) {
      const n = p.split('/').pop(), body = rq.postData() ? JSON.parse(rq.postData()) : {}; log.push({ k: 'rpc', n, body })
      if (n === 'tag_totals') return json(st.totals); if (n === 'tag_months') return json(st.months)
      return json(n === 'settle_allowance' ? 0 : [])
    }
    if (!p.startsWith('/rest/v1/')) return json({})
    const tb = p.split('/').pop(), q = u.search
    const single = (rq.headers()['accept'] || '').includes('vnd.pgrst.object')
    if (tb === 'expense_tags' && (m === 'POST' || m === 'DELETE')) { // bulk tagging: add one tag to many expenses, or take tags off
      const bodyRows = m === 'POST' ? JSON.parse(rq.postData()) : []
      const ids = m === 'POST' ? bodyRows.map(r => r.expense_id) : ((decodeURIComponent(q).match(/expense_id=in\.\(([^)]*)\)/) || [])[1] || '').split(',').filter(Boolean)
      const tag = m === 'POST' ? bodyRows[0].tag_id : ((q.match(/tag_id=eq\.([^&]+)/) || [])[1] || null)
      log.push({ k: 'BULK', ids, body: { [m === 'POST' ? 'add' : 'remove']: tag } }); st.bulkCalls = (st.bulkCalls || 0) + 1
      if (st.failOnBulk && st.bulkCalls === st.failOnBulk) return json({ message: 'network down', code: 'XX' }, 500)
      if (ids.some(id => id.startsWith('skip-') || !st.expenses.some(x => x.id === id && !x.bill_id && (!o.asKid || x.member_id === 'k1')))) return json({ message: 'new row violates row-level security policy for table "expense_tags"', code: '42501' }, 403)
      for (const x of st.expenses) if (ids.includes(x.id)) { const cur = tagsOf(x); x.tag_ids = m === 'POST' ? [...new Set([...cur, tag])] : tag ? cur.filter(t => t !== tag) : []; delete x.tag_id }
      return json(ids.map(expense_id => ({ expense_id })), m === 'POST' ? 201 : 200)
    }
    if (m === 'POST') {
      const body = JSON.parse(rq.postData()); log.push({ k: 'POST', tb, body })
      if (tb === 'tags') { const row = { id: st.newTagId, name: body.name, archived: false }; st.tags.push(row); return route.fulfill({ status: 201, contentType: 'application/json', headers: cors, body: JSON.stringify(single ? row : [row]) }) }
      return route.fulfill({ status: 201, headers: cors, body: '' })
    }
    if (m === 'PATCH' && tb === 'expenses' && q.includes('id=in.')) {
      const ids = ((decodeURIComponent(q).match(/id=in\.\(([^)]*)\)/) || [])[1] || '').split(',').filter(Boolean).map(x => x.replace(/"/g, ''))
      const body = JSON.parse(rq.postData()); log.push({ k: 'BULK', ids, body }); st.bulkCalls = (st.bulkCalls || 0) + 1
      if (st.failOnBulk && st.bulkCalls === st.failOnBulk) return json({ message: 'network down', code: 'XX' }, 500)
      const changed = ids.filter(id => !id.startsWith('skip-') && st.expenses.some(x => x.id === id && !x.bill_id && (!o.asKid || x.member_id === 'k1')))
      for (const x of st.expenses) if (changed.includes(x.id)) Object.assign(x, body)
      return json(changed.map(id => ({ id })))
    }
    if (m === 'PATCH' || m === 'DELETE') {
      log.push({ k: m, tb, q, body: rq.postData() ? JSON.parse(rq.postData()) : null })
      if (st.patchError && tb === st.patchError.tb) return json({ message: st.patchError.message, code: st.patchError.code }, 409)
      if (m === 'PATCH' && tb === 'tags') { const id = (q.match(/id=eq\.([^&]+)/) || [])[1]; const row = st.tags.find(x => x.id === id); if (row) Object.assign(row, JSON.parse(rq.postData())) }
      return json([{ id: 'ok' }])
    }
    if (tb === 'tags') return json([...st.tags].sort((a, b) => a.name.localeCompare(b.name))) // the real query orders by name
    if (tb === 'expenses') {
      log.push({ k: 'GET', tb, q })
      if (u.searchParams.get('tag_id')) return json(st.detail)
      let rows = st.expenses; for (const r of u.searchParams.getAll('spent_on')) { const [op, ...v] = r.split('.'); const val = v.join('.'); rows = rows.filter(x => op === 'gte' ? x.spent_on >= val : op === 'lt' ? x.spent_on < val : true) }
      return json(withEt(rows))
    }
    const map = { categories: cats, members: [P, KID], bills: st.bills, bill_payments: [] }
    let rows = map[tb] || []; const uid = u.searchParams.get('user_id'); if (tb === 'members' && uid) rows = rows.filter(r => 'eq.' + r.user_id === uid)
    return json(single ? (rows[0] ?? null) : rows)
  })
  await page.goto('http://localhost:5173' + path); await page.waitForTimeout(1100)
  return { b, page, log, errors, dialogs, st }
}
const posts = (s, tb) => s.log.filter(l => l.k === 'POST' && l.tb === tb)
const patches = (s, tb = 'expenses') => s.log.filter(l => l.k === 'PATCH' && l.tb === tb)


const mk = (id, o = {}) => ({ id, family_id: 'f1', member_id: 'p1', category_id: 'g', amount_cents: 1000, note: id, spent_on: `${ym(0)}-05`, bill_id: null, monthly_fee: false, tag_id: null, edited_at: null, edited_by: null, receipt_path: null, ...o })
const base = () => [
  mk('apple', { tag_ids: ['t1'], amount_cents: 1000 }), mk('bread'), mk('cheese', { tag_ids: ['t2'], amount_cents: 3000 }),
  mk('internet', { bill_id: 'b1', monthly_fee: true, amount_cents: 4000, category_id: 'h' }),
  mk('insurance', { bill_id: 'b2', monthly_fee: false, tag_ids: ['t1'], amount_cents: 60000, category_id: 'h' }), mk('fruit', { tag_ids: ['t1'], amount_cents: 500 }),
]
const names = async pg => (await pg.locator('.card:has(h2:text-matches("^(Recent|Expenses)$")) .row.item .grow > div:first-child').allInnerTexts()).map(x => x.replace(/^\S+\s/, '').replace(/ 📎$/, '').trim())
const rec = pg => pg.locator('.card:has(h2:text-matches("^(Recent|Expenses)$"))')


const monthWord = key => new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, 1).toLocaleDateString('en-IE', { month: 'long', year: 'numeric' })
const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const shortD = iso => `${Number(iso.slice(8, 10))} ${SHORT[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`
const items = () => [mk('apple', { spent_on: `${ym(0)}-01` }), mk('bread', { spent_on: `${ym(0)}-02` }), mk('cheese', { spent_on: `${ym(0)}-03` }), mk('dates', { spent_on: `${ym(0)}-04` })]
;(async () => {
  /* ===== one expense, from Edit expense ===== */
  let s = await open('/', { expenses: items() }), pg = s.page
  await pg.locator('[role=button]:has-text("apple")').click(); await pg.waitForSelector('h2:text-is("Edit expense")')
  ok((await pg.locator('.movecard').innerText()).includes(monthWord(ym(0))) && await pg.getByRole('button', { name: 'Move to another month' }).count() === 1, 'Edit expense says which month it counts in, with a Move to another month button')
  await pg.getByRole('button', { name: 'Move to another month' }).click(); await pg.waitForSelector('h2:text-is("Move to another month")')
  const rows = await pg.locator('.monthrow').allInnerTexts()
  ok(rows.length === 26 && rows[0].includes('Not yet') && rows[1].includes(monthWord(ym(0))) && rows[1].includes('Where it is now'), 'the list has the next month (not yet), this month (where it is now) and 24 months back: ' + rows.length)
  ok(await pg.locator('.monthrow input').first().isDisabled() && await pg.locator('.monthrow input').nth(1).isDisabled() && await pg.locator('.monthrow input').nth(2).isEnabled(), 'the next month and the current one cannot be chosen')
  ok(await pg.locator('.monthrow input').nth(2).isChecked() && await pg.getByLabel('Exact date').inputValue() === `${ym(-1)}-01`, 'last month is preselected and the exact date keeps the day: ' + await pg.getByLabel('Exact date').inputValue())
  ok((await pg.locator('.modal').nth(1).locator('.primary').innerText()) === `Move to ${shortD(`${ym(-1)}-01`)}`, 'the button says the final date: ' + await pg.locator('.modal').nth(1).locator('.primary').innerText())
  await pg.locator('.monthrow input').nth(4).check()
  ok(await pg.getByLabel('Exact date').inputValue() === `${ym(-3)}-01`, 'choosing another month moves the date with it')
  await pg.getByLabel('Exact date').fill(`${ym(-3)}-17`); await pg.waitForTimeout(150)
  ok((await pg.locator('.modal').nth(1).locator('.primary').innerText()) === `Move to ${shortD(`${ym(-3)}-17`)}`, 'the exact date can be changed')
  await pg.getByLabel('Exact date').fill(`${ym(-2)}-09`); await pg.waitForTimeout(150)
  ok(await pg.locator('.monthrow input').nth(3).isChecked(), 'a date in another month selects that month')
  await pg.getByLabel('Exact date').fill(`${ym(1)}-05`); await pg.waitForTimeout(150)
  ok(await pg.locator('.modal').nth(1).locator('[role=alert]').count() === 1 && await pg.locator('.modal').nth(1).locator('.primary').isDisabled(), 'a future date is refused with a message and the button is disabled')
  await pg.locator('.monthrow input').nth(2).check(); await pg.locator('.modal').nth(1).locator('.primary').click(); await pg.waitForTimeout(700)
  const p1 = s.log.filter(l => l.k === 'PATCH' && l.tb === 'expenses')
  ok(p1.length === 1 && p1[0].q.includes('id=eq.apple') && JSON.stringify(p1[0].body) === `{"spent_on":"${ym(-1)}-01"}`, 'Move sends only the new date: ' + JSON.stringify(p1.map(x => x.body)))
  ok(await pg.locator('h2:text-is("Edit expense")').count() === 0, 'and the form closes')
  ok(s.errors.length === 0, 'no page errors ' + s.errors.join('|'))
  await s.b.close()

  /* ===== a bill payment and an expense that is not yours cannot be moved (they cannot be selected either) ===== */
  /* ===== several at once, from Select ===== */
  s = await open('/', { expenses: items() }); pg = s.page
  await pg.click('button:text-is("Select")')
  for (const n of ['apple', 'bread', 'cheese']) await pg.locator(`[role=checkbox]:has-text("${n}")`).click()
  await pg.getByRole('button', { name: /Move to month/ }).click(); await pg.waitForSelector('h2:has-text("Move 3 expenses to")')
  const chips = await pg.locator('.sheet .chips .chip').allInnerTexts()
  ok(chips.length === 7 && chips[0].includes('✓') === false && chips[chips.length - 1] === 'Earlier…', 'the sheet offers six months and Earlier…: ' + JSON.stringify(chips))
  await pg.locator('.sheet .chips .chip', { hasText: monthWord(ym(-2)) }).click()
  const sum = await pg.locator('.sheet [role=status]').innerText()
  ok(sum.includes('3 expenses') && sum.includes(monthWord(ym(-2))) && sum.includes(`1 ${SHORT[Number(ym(0).slice(5, 7)) - 1]} → 1 ${SHORT[Number(ym(-2).slice(5, 7)) - 1]}`), 'it says how many move, where, and each date change: ' + sum)
  await pg.getByRole('button', { name: /^Move 3 expenses to/ }).click(); await pg.waitForTimeout(800)
  const b1 = s.log.filter(l => l.k === 'BULK')
  ok(b1.length === 3 && b1.every(b => b.body.spent_on && b.ids.length === 1) && b1.map(b => b.body.spent_on).sort().join() === [`${ym(-2)}-01`, `${ym(-2)}-02`, `${ym(-2)}-03`].join(), 'one request per distinct new date, each keeps its own day: ' + JSON.stringify(b1.map(b => [b.ids, b.body])))
  const status = await rec(pg).locator('[role=status]').innerText()
  ok(status.includes(`Moved 3 expenses to ${monthWord(ym(-2))}.`) && status.includes('Undo'), 'a message says what happened and offers Undo: ' + status.replace(/\n/g, ' '))
  ok(await pg.locator('.actionbar').count() === 0, 'select mode ends')
  await rec(pg).locator('button:text-is("Undo")').click(); await pg.waitForTimeout(800)
  const b2 = s.log.filter(l => l.k === 'BULK').slice(3)
  ok(b2.length === 3 && b2.map(b => b.body.spent_on).sort().join() === [`${ym(0)}-01`, `${ym(0)}-02`, `${ym(0)}-03`].join(), 'Undo puts each back on its own date: ' + JSON.stringify(b2.map(b => b.body)))
  ok((await rec(pg).locator('[role=status]').innerText()).includes('Put back 3 expenses.'), 'and says so')
  await s.b.close()

  /* ===== one date for all ===== */
  s = await open('/', { expenses: items() }); pg = s.page
  await pg.click('button:text-is("Select")'); await pg.click('button:has-text("Select all")')
  await pg.getByRole('button', { name: /Move to month/ }).click(); await pg.waitForSelector('h2:has-text("Move 4 expenses to")')
  await pg.getByLabel(/Use one date for all/).check(); await pg.locator('.modal').nth(0).locator('.sheet input[type=date]').fill(`${ym(-1)}-15`); await pg.waitForTimeout(150)
  await pg.getByRole('button', { name: /^Move 4 expenses to/ }).click(); await pg.waitForTimeout(800)
  const b3 = s.log.filter(l => l.k === 'BULK')
  ok(b3.length === 1 && b3[0].ids.length === 4 && b3[0].body.spent_on === `${ym(-1)}-15`, 'one date for all: a single request for the four: ' + JSON.stringify(b3.map(b => [b.ids.length, b.body])))
  await s.b.close()

  /* ===== a partial result and an error part-way ===== */
  s = await open('/', { expenses: items(), failOnBulk: 2 }); pg = s.page
  await pg.click('button:text-is("Select")'); await pg.click('button:has-text("Select all")')
  await pg.getByRole('button', { name: /Move to month/ }).click(); await pg.getByRole('button', { name: /^Move 4 expenses to/ }).click(); await pg.waitForTimeout(900)
  const em = await rec(pg).locator('[role=status]').innerText()
  ok(em.includes('Moved 1 of 4 before an error') && em.includes('network down') && em.includes('Undo'), 'an error part-way says how far it got and still offers Undo for what moved: ' + em.replace(/\n/g, ' '))
  await s.b.close()

  console.log(results.join('\n')); console.log(`\n${results.filter(r => r.startsWith('PASS')).length} passed, ${results.filter(r => r.startsWith('FAIL')).length} failed`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.log(results.join('\n')); console.error('CRASH', e); process.exit(1) })
