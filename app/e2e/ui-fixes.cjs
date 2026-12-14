// Dialogs (focus, Escape, labels), load failures with Try again, page titles, named Getting-started links, line icons in the menu.
const { chromium } = require('playwright')
const SB = 'https://jqvdmqnipozgmhecooil.supabase.co', REF = 'jqvdmqnipozgmhecooil', ORIGIN = 'http://localhost:5173'
const results = []; let failed = false
const ok = (c, m) => { results.push((c ? 'PASS' : 'FAIL') + ': ' + m); if (!c) failed = true }
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url')
const jwt = () => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', aud: 'authenticated', role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`
const USER = { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 'alex@example.test', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }
const ME = { user_id: 'u1', family_id: 'f1', display_name: 'Alex', role: 'parent', username: 'alex', created_at: '2026-02-10T09:00:00Z' }

async function open(path, st = {}) {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 1100 } })
  const errors = []; const page = await ctx.newPage()
  page.on('pageerror', e => errors.push(e.message))
  const sess = { access_token: jwt(), refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: USER }
  await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [`sb-${REF}-auth-token`, JSON.stringify(sess)])
  const sent = []
  await page.route(SB + '/**', async route => {
    const rq = route.request(), u = new URL(rq.url()), p = u.pathname, m = rq.method()
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    const json = (x, s = 200) => route.fulfill({ status: s, contentType: 'application/json', headers: cors, body: JSON.stringify(x) })
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    if (p.startsWith('/auth/v1/')) return json(p.endsWith('/user') ? USER : {})
    if (p.startsWith('/rest/v1/rpc/')) { const n = p.split('/').pop(); sent.push(n); return json(n === 'family_codes' ? [{ parent_code: 'aaaaaaaaaaaa', kid_code: 'bbbbbbbbbbbb' }] : n === 'rotate_invite_codes' ? [{ parent_code: 'cccccccccccc', kid_code: 'dddddddddddd' }] : []) }
    if (!p.startsWith('/rest/v1/')) return json({})
    const tb = p.split('/').pop(); const single = (rq.headers()['accept'] || '').includes('vnd.pgrst.object')
    if (tb === st.fail && st.failing) return json({ message: 'boom' }, 500)
    if (tb === 'members') return json(single ? ME : u.searchParams.get('role') === 'eq.child' ? [] : [ME])
    if (tb === 'families') return json(single ? { id: 'f1', name: 'The Smiths' } : [{ id: 'f1', name: 'The Smiths' }])
    return json(single ? null : [])
  })
  await page.goto(ORIGIN + path); await page.waitForTimeout(1200)
  return { b, page, st, errors, sent }
}

;(async () => {
  /* page titles and Getting started */
  let s = await open('/'), pg = s.page
  ok(await pg.locator('main h1').count() === 1, 'Home has one page title')
  const links = await pg.locator('.start-actions .btn-link').allInnerTexts()
  ok(links.length >= 2 && new Set(links).size === links.length && !links.some(t => /^Go\b/.test(t)), 'Getting started links all say where they go: ' + links.map(t => t.split('\n')[0]).join(' | '))
  await pg.click('.usermenu-btn'); await pg.waitForTimeout(200)
  const menu = await pg.locator('.menu').innerText()
  ok(!/[\u{1F464}\u{1F3E0}⚙↩]/u.test(menu) && await pg.locator('.menu [role=menuitem] svg').count() === 4, 'the name menu uses line icons, not emoji')
  await s.b.close()
  for (const [path, name] of [['/jars', 'Jars'], ['/goals', 'Goals'], ['/review', 'Review'], ['/plan', 'Plan']]) {
    s = await open(path); pg = s.page
    ok(await pg.locator('main h1').count() === 1 && (await pg.locator('main h1').innerText()).trim() === name, `${name} has a page title (${await pg.locator('main h1').allInnerTexts()} ${s.errors.join(';').slice(0,200)})`)
    await s.b.close()
  }

  /* dialog: labelled, focus moves in, Tab stays inside, Escape closes, focus returns */
  s = await open('/settings?tab=family'); pg = s.page
  const opener = pg.locator('button:has-text("Replace both codes"), button:has-text("New codes"), button:has-text("Replace")').first()
  await opener.click(); await pg.waitForTimeout(300)
  const dlg = pg.locator('[role=dialog]')
  ok(await dlg.count() === 1 && await dlg.getAttribute('aria-modal') === 'true', 'a confirmation is a modal dialog')
  const labelId = await dlg.getAttribute('aria-labelledby')
  ok(labelId && (await pg.locator('#' + CSS_ESC(labelId)).innerText()).includes('Replace both invite codes'), 'the dialog is labelled by its title')
  ok(await pg.evaluate(() => document.activeElement?.textContent) === 'Keep it as it is', 'focus starts on the safe choice')
  for (let i = 0; i < 4; i++) await pg.keyboard.press('Tab')
  ok(await pg.evaluate(() => !!document.activeElement?.closest('[role=dialog]')), 'Tab cannot leave the dialog')
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(200)
  ok(await dlg.count() === 0 && !s.sent.includes('rotate_invite_codes'), 'Escape closes it and changes nothing')
  ok(await pg.evaluate(() => document.activeElement?.textContent ?? '').then(t => /Replace|codes/i.test(t)), 'focus goes back to the button that opened it')
  await opener.click(); await pg.waitForTimeout(200)
  await pg.locator('[role=dialog] button.danger').click(); await pg.waitForTimeout(500)
  ok(s.sent.includes('rotate_invite_codes') && await dlg.count() === 0, 'the action button names the action and does it')
  await s.b.close()

  /* load failures say so and can be retried */
  s = await open('/settings?tab=config', { fail: 'classification_rules', failing: true }); pg = s.page
  ok((await pg.locator('.load-error').first().innerText()).includes('Could not load your rules'), 'a failed rules load says so')
  s.st.failing = false; await pg.click('.load-error button:text-is("Try again")'); await pg.waitForTimeout(600)
  ok(await pg.locator('.load-error').count() === 0, 'Try again loads them')
  await s.b.close()
  s = await open('/', { fail: 'members', failing: true }); pg = s.page
  const t = await pg.locator('body').innerText()
  ok(t.includes('Could not load your family') && !t.includes('Welcome'), 'a failed member load shows a retry, not the Setup screen')
  s.st.failing = false; await pg.click('button:text-is("Try again")'); await pg.waitForTimeout(800)
  ok(await pg.locator('nav.tabs').count() === 1, 'Try again gets the member back into the app')
  await s.b.close()

  console.log(results.join('\n')); process.exit(failed ? 1 : 0)
})()
function CSS_ESC(s) { return s.replace(/[\\:]/g, '\\$&') } // escapes the backslash itself as well as the colon
