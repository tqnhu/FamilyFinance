const { chromium } = require('playwright')
const S = process.argv[2]
const SB = 'https://jqvdmqnipozgmhecooil.supabase.co', REF = 'jqvdmqnipozgmhecooil'
const P = { user_id: 'p1', family_id: 'f1', display_name: 'Mum', role: 'parent', username: 'mum' }
const MIA = { user_id: 'k1', family_id: 'f1', display_name: 'Mia', role: 'child', username: 'mia' }
const LEO = { user_id: 'k2', family_id: 'f1', display_name: 'Leo', role: 'child', username: 'leo' }
const results = []; let failed = false
const ok = (c, m) => { results.push((c ? 'PASS' : 'FAIL') + ': ' + m); if (!c) failed = true }
const today = new Date().toISOString()

const balances = [
  { child_id: 'k1', jar: 'spend', balance_cents: 3240 }, { child_id: 'k1', jar: 'save', balance_cents: 4100 }, { child_id: 'k1', jar: 'give', balance_cents: 1300 },
  { child_id: 'k2', jar: 'spend', balance_cents: 900 }, { child_id: 'k2', jar: 'save', balance_cents: 2500 }, { child_id: 'k2', jar: 'give', balance_cents: 0 },
]
const requests = [{ id: 'r1', child_id: 'k1', jar: 'spend', item: 'Phone case', amount_cents: 1200, status: 'pending', decision_note: null, created_at: today }]
const entries = [{ id: 'e1', child_id: 'k1', jar: 'spend', amount_cents: 800, kind: 'allowance', note: '', created_at: today }]
const allowances = [{ child_id: 'k1', weekly_cents: 800, spend_pct: 40, save_pct: 50, give_pct: 10, match_pct: 0, next_pay_on: '2026-12-11' }]
const goals = [
  { id: 'g1', name: 'Summer holiday', emoji: '🏖️', target_cents: 150000, status: 'active', deadline: null, created_at: '2026-01-01', reached_on: null },
  { id: 'g2', name: 'New bike', emoji: '🚲', target_cents: 30000, status: 'active', deadline: null, created_at: '2026-02-01', reached_on: null },
  { id: 'g3', name: 'Garden tools', emoji: '🏠', target_cents: 8500, status: 'reached', deadline: null, created_at: '2026-01-01', reached_on: '2026-03-01' },
]
const contribs = [{ id: 'c1', goal_id: 'g1', member_id: 'k1', amount_cents: 84000, created_at: today }, { id: 'c2', goal_id: 'g2', member_id: 'k2', amount_cents: 5000, created_at: today }]

async function open(path, o = {}) {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: o.width ?? 390, height: 1400 } })
  const errors = []; const page = await ctx.newPage()
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error' && !/status of [45]\d\d|Failed to load resource/.test(m.text())) errors.push(m.text()) })
  const me = o.asKid ? MIA : P
  const sess = { access_token: 'x.y.z', refresh_token: 'r', token_type: 'bearer', expires_in: 36000, expires_at: Math.floor(Date.now() / 1000) + 36000, user: { id: me.user_id, email: 'a@b.c', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: today } }
  await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [`sb-${REF}-auth-token`, JSON.stringify(sess)])
  await page.route(SB + '/**', async route => {
    const rq = route.request(), u = new URL(rq.url()), p = u.pathname
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    const json = (x, s = 200) => route.fulfill({ status: s, contentType: 'application/json', headers: cors, body: JSON.stringify(x) })
    if (rq.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    if (p.startsWith('/rest/v1/rpc/')) return json(p.endsWith('settle_allowance') ? 0 : p.endsWith('child_stats') ? { streak: 0, best_streak: 0, badges: [] } : [])
    if (!p.startsWith('/rest/v1/')) return json({})
    if (rq.method() !== 'GET') return json([])
    const tb = p.split('/').pop(), single = (rq.headers()['accept'] || '').includes('vnd.pgrst.object')
    const map = { members: [me, MIA, LEO].filter((m, i, a) => a.indexOf(m) === i), jar_balances: balances, purchase_requests: requests, jar_entries: entries, allowances, goals, goal_contributions: contribs, families: [{ id: 'f1', name: 'The Smiths', ai_help: false }] }
    let rows = map[tb] || []
    const uid = u.searchParams.get('user_id'), role = u.searchParams.get('role')
    if (tb === 'members' && uid) rows = rows.filter(r => 'eq.' + r.user_id === uid)
    if (tb === 'members' && role) rows = rows.filter(r => 'eq.' + r.role === role)
    if (tb === 'jar_balances' && u.searchParams.get('jar')) rows = rows.filter(r => 'eq.' + r.jar === u.searchParams.get('jar') && (!o.asKid || r.child_id === 'k1'))
    return json(single ? (rows[0] ?? null) : rows)
  })
  await page.goto('http://localhost:5173' + path); await page.waitForTimeout(1100)
  return { b, page, errors }
}
const rect = (pg, sel) => pg.evaluate(s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), r: Math.round(r.right) } }, sel)
const txt = (pg, sel) => pg.locator(sel).first().innerText().then(t => t.replace(/\s+/g, ' ')).catch(() => '')

;(async () => {
  /* Jars, parent, wide: kid rail on the left, kids in the middle, requests on the right */
  let s = await open('/jars', { width: 1400 }), pg = s.page
  await pg.waitForSelector('.jars-wide')
  const rail = await rect(pg, '.kid-rail'), main = await rect(pg, '.jars-main'), side = await rect(pg, '.jars-side')
  ok(rail && main && side && rail.r <= main.x + 2 && main.r <= side.x + 2, 'the kid rail is on the left, the kids in the middle, what is waiting on the right: ' + JSON.stringify([rail, main, side]))
  const tabs = (await pg.locator('.kid-rail [role=tab]').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim())
  ok(tabs.length === 3 && tabs[0].startsWith('All kids') && tabs[1].includes('Mia') && tabs[2].includes('Leo'), 'the rail lists All kids, Mia and Leo: ' + JSON.stringify(tabs))
  ok((await pg.locator('.kid-card').count()) === 2 && (await txt(pg, '.jars-main')).includes('Mia') && (await txt(pg, '.jars-main')).includes('Leo'), 'All kids shows a card for each child')
  ok((await txt(pg, '.jars-side')).includes('Phone case') && (await txt(pg, '.jars-side')).includes('Approve'), 'the waiting request, with Approve, is in the right column')
  ok((await pg.locator('.kid-rail [role=tab]').nth(1).innerText()).includes('1'), 'the rail shows that Mia has a request waiting')
  await pg.locator('.kid-rail [role=tab]').nth(1).click(); await pg.waitForTimeout(300)
  ok(await pg.locator('.kid-rail [role=tab][aria-selected=true]').innerText().then(t => t.includes('Mia')), 'picking Mia marks her tab as selected')
  const one = await txt(pg, '.jars-main')
  ok(one.includes('Mia') && one.includes('Add or remove money') && !one.includes('Leo'), 'then the middle shows only Mia, with Add or remove money: ' + one.slice(0, 120))
  ok((await pg.locator('.jars-main .jar').count()) === 3, 'with her three jars')
  ok(s.errors.length === 0, 'no console errors on the parent wide view: ' + s.errors.join(' | ')); await s.b.close()

  /* Jars, parent, phone: still the accordion */
  s = await open('/jars', { width: 390 }); pg = s.page
  await pg.waitForSelector('.kid-head')
  ok((await pg.locator('.jars-wide').count()) === 0 && (await pg.locator('.kid-head').count()) === 2, 'on a phone the parent still sees one accordion row per child')
  ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'and nothing scrolls sideways')
  await s.b.close()

  /* Jars, child, wide: jars and lists left, plant and note right */
  s = await open('/jars', { width: 1400, asKid: true }); pg = s.page
  await pg.waitForSelector('.child-wide')
  const cm = await rect(pg, '.child-main'), cs = await rect(pg, '.child-side')
  ok(cm && cs && cm.r <= cs.x + 2 && cs.w >= 330 && cs.w <= 345, 'a child sees the jars on the left and a 340 px column on the right: ' + JSON.stringify([cm, cs]))
  ok((await pg.locator('.child-main .jar').count()) === 3 && (await pg.locator('.child-main .actions button').count()) === 2, 'the three jars and the two buttons are in the main column')
  ok((await txt(pg, '.child-main')).includes('My requests') && (await txt(pg, '.child-main')).includes('Phone case') && (await txt(pg, '.child-main')).includes('Recent'), 'requests and recent activity are in the main column')
  ok((await pg.locator('.child-side svg.plant').count()) === 1 && (await txt(pg, '.child-side')).includes('Good to know'), 'the plant and the note are in the right column')
  await pg.getByRole('button', { name: /Ask to buy/ }).click()
  ok(await pg.getByRole('dialog').count() === 1, 'Ask to buy still opens its sheet from the wide layout')
  ok(s.errors.length === 0, 'no console errors on the child wide view: ' + s.errors.join(' | ')); await s.b.close()

  /* Jars, child, phone: no grid, plant above the buttons as before */
  s = await open('/jars', { width: 390, asKid: true }); pg = s.page
  await pg.waitForSelector('.jars')
  const plant = await rect(pg, 'svg.plant'), btn = await rect(pg, '.actions')
  ok((await pg.locator('.child-wide').count()) === 0 && plant && btn && plant.y < btn.y, 'on a phone the child view keeps its single column, plant above the buttons')
  await s.b.close()

  /* Goals, wide: a hero goal on the left, compact cards, Reached together and the note on the right (mock-up C) */
  s = await open('/goals', { width: 1400 }); pg = s.page
  await pg.waitForSelector('.goal-hero')
  const hero = await rect(pg, '.goal-hero'), gs = await rect(pg, '.goals-side')
  ok(hero && gs && hero.r <= gs.x + 2 && gs.w >= 370 && gs.w <= 385, 'goals: the hero goal on the left, a 380 px column on the right: ' + JSON.stringify([hero, gs]))
  ok((await txt(pg, '.goals-head')).includes('Goals') && (await txt(pg, '.goals-head')).includes('saved together') && (await txt(pg, '.goals-head')).includes('2 active') && (await txt(pg, '.goals-head')).includes('1 reached'), 'the header says how much is saved together, how many goals are active and reached: ' + await txt(pg, '.goals-head'))
  const nb = await rect(pg, '.goals-head button')
  ok(nb && nb.w < 250 && nb.x > 900, 'New family goal is a small button at the right of the header, not a full-width bar: ' + JSON.stringify(nb))
  const ht = await txt(pg, '.goal-hero')
  ok(ht.includes('Summer holiday') && ht.includes('56%') && ht.includes('€840') && ht.includes('goal €1,500') && ht.toLowerCase().includes('at our pace') && ht.includes('About') && ht.toLowerCase().includes('who is helping') && ht.includes('Mia'), 'the hero shows the name, the percentage, the amounts, the pace and who is helping: ' + ht.slice(0, 200))
  ok((await pg.locator('.goal-hero svg.plant').getAttribute('width')) === '150', 'the hero plant is drawn big')
  ok((await pg.locator('.goal-hero input[type=range]').count()) === 1 && !(await txt(pg, '.goals-side')).includes('What if'), 'the what-if slider is in the hero only')
  const sideT = await txt(pg, '.goals-side')
  ok(sideT.includes('Other goals') && sideT.includes('New bike') && sideT.includes('17%') && sideT.includes('€50.00 of €300.00') && sideT.includes('Reached together') && sideT.includes('Garden tools') && await pg.locator('.goals-side .learn-note').count() === 1, 'the right column has Other goals, Reached together and the note: ' + sideT.slice(0, 220))
  ok((await pg.locator('.goal-mini button:text-is("Add")').count()) === 1, 'each other goal has an Add button')
  await pg.getByRole('button', { name: /Add money/ }).first().click()
  ok(await pg.getByRole('dialog').count() === 1, 'Add money still opens its sheet')
  await pg.keyboard.press('Escape')
  await pg.locator('.goal-mini button:text-is("Add")').click()
  ok(await pg.getByRole('dialog').count() === 1, 'and so does Add on a smaller goal')
  ok(s.errors.length === 0, 'no console errors on Goals: ' + s.errors.join(' | ')); await s.b.close()

  /* Goals, phone: one column in the old order */
  s = await open('/goals', { width: 390 }); pg = s.page
  await pg.waitForSelector('.goals-wide')
  ok((await pg.locator('.goal-hero').count()) === 0 && (await pg.locator('.goal-mini').count()) === 0, 'on a phone every goal is the full card')
  const heads = (await pg.locator('main h2').allInnerTexts()).map(t => t.trim())
  ok(heads[0].includes('Summer holiday') && heads[1].includes('New bike') && heads[heads.length - 1].includes('Reached together'), 'in the old order: ' + JSON.stringify(heads))
  ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'and nothing scrolls sideways')
  await s.b.close()

  console.log(results.join('\n')); console.log(`\n${results.filter(r => r.startsWith('PASS')).length} passed, ${results.filter(r => r.startsWith('FAIL')).length} failed`)
  process.exit(failed ? 1 : 0)
})()
