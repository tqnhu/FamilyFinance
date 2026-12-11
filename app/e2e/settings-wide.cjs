const { chromium } = require('playwright')
const SB = 'https://jqvdmqnipozgmhecooil.supabase.co', REF = 'jqvdmqnipozgmhecooil'
const P = { user_id: 'p1', family_id: 'f1', display_name: 'Mum', role: 'parent', username: 'mum' }
const results = []; const ok = (c, m) => { results.push((c ? 'PASS' : 'FAIL') + ': ' + m); if (!c) process.exitCode = 1 }
const sess = { access_token: 'x.y.z', refresh_token: 'r', token_type: 'bearer', expires_in: 36000, expires_at: Math.floor(Date.now() / 1000) + 36000, user: { id: 'p1', email: 'a@b.c', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } }
async function open(width, tab) {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width, height: 900 } }); const page = await ctx.newPage()
  await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [`sb-${REF}-auth-token`, JSON.stringify(sess)])
  await page.route(SB + '/**', async route => {
    const rq = route.request(), p = new URL(rq.url()).pathname
    const h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    const json = x => route.fulfill({ status: 200, contentType: 'application/json', headers: h, body: JSON.stringify(x) })
    if (rq.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: h })
    if (p.includes('/rpc/') || !p.startsWith('/rest/v1/')) return json(p.includes('/rpc/') ? [] : {})
    const tb = p.split('/').pop(); const single = (rq.headers()['accept'] || '').includes('vnd.pgrst.object')
    const rows = { members: [P], categories: [], families: [{ id: 'f1', name: 'Nguyen', ai_help: false }] }[tb] || []
    return json(single ? (rows[0] ?? null) : rows)
  })
  await page.goto('http://localhost:5173/settings?tab=' + tab); await page.waitForTimeout(1200)
  return { b, page }
}
;(async () => {
  let s = await open(1280, 'profile'), pg = s.page
  const box = async sel => pg.locator(sel).first().boundingBox()
  const t1 = await box('[role=tab]:has(span:text-is("My profile"))'), t2 = await box('[role=tab]:has(span:text-is("Family"))'), c1 = await box('.settings-cols > .card')
  ok(t1 && t2 && t2.y > t1.y + 20 && Math.abs(t1.x - t2.x) < 2, 'wide: the three sections are a vertical menu on the left')
  ok(await pg.locator('.seg-about:visible').count() >= 3 && (await pg.locator('.seg').innerText()).includes('Members and invite codes'), 'wide: each section has a line saying what it holds')
  ok(c1 && t1 && c1.x > t1.x + t1.width, 'wide: the cards sit to the right of the menu')
  const cards = await pg.locator('.settings-cols > .card').evaluateAll(els => new Set(els.map(e => Math.round(e.getBoundingClientRect().x))).size)
  ok(cards === 2, 'wide: the cards fill two columns (' + cards + ')')
  await pg.click('[role=tab]:has(span:text-is("Family"))'); await pg.waitForTimeout(400)
  ok(await pg.locator('h2:text-is("Your family")').isVisible(), 'wide: the menu switches sections')
  await s.b.close()
  s = await open(390, 'profile'); pg = s.page
  ok(await pg.locator('.seg-about:visible').count() === 0, 'phone: no descriptions, the same three tabs as before')
  const a = await pg.locator('[role=tab]').evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().y)))
  ok(new Set(a).size === 1, 'phone: the tabs stay in one row')
  await s.b.close()
  console.log(results.join('\n')); console.log(`${results.filter(r => r.startsWith('PASS')).length}/${results.length} passed`)
})()
