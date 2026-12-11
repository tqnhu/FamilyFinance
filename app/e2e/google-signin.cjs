const { chromium } = require('playwright')
const SB = 'https://jqvdmqnipozgmhecooil.supabase.co'
const results = []; let failed = false
const ok = (c, m) => { results.push((c ? 'PASS' : 'FAIL') + ': ' + m); if (!c) failed = true }

;(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 900 } })
  const page = await ctx.newPage(); const errors = [], hits = [], rpcs = []
  page.on('pageerror', e => errors.push(e.message))
  await page.route(SB + '/**', async route => {
    const rq = route.request(), u = new URL(rq.url())
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    if (rq.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    if (u.pathname === '/auth/v1/authorize') { hits.push(u); return route.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Google stub</h1>' }) }
    if (u.pathname.startsWith('/rest/v1/rpc/')) rpcs.push(u.pathname)
    return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: '{}' })
  })
  await page.goto('http://localhost:5173/'); await page.waitForSelector('button:text-is("Sign in")')
  const g = page.locator('button.google')
  ok(await g.count() === 1 && (await g.innerText()).trim() === 'Continue with Google', 'sign-in: one "Continue with Google" button')
  ok(await g.getAttribute('type') === 'button', 'it is a plain button, so it never submits the password form')
  const order = await page.evaluate(() => { const f = document.querySelector('form'), g = document.querySelector('button.google'); return !!(f.compareDocumentPosition(g) & Node.DOCUMENT_POSITION_FOLLOWING) })
  ok(order, 'it sits under the form (layout B)')
  ok(await page.locator('.or').count() === 1, 'with an "or" divider')
  ok((await g.boundingBox()).height >= 44, 'tall enough to tap (at least 44px)')
  await page.click('button:text-is("New here? Create an account")'); await page.waitForSelector('button:text-is("Create account")')
  ok(await page.locator('button.google').count() === 1, 'create account: the same button')
  await page.click('button:text-is("Have an account? Sign in")')
  await page.click('button:text-is("Forgot your password?")'); await page.waitForSelector('h1:text-is("Forgot your password?")')
  ok(await page.locator('button.google').count() === 0, 'forgot password: no Google button')
  await page.click('button:text-is("Back to sign in")')
  await page.click('button.google'); await page.waitForSelector('h1:text-is("Google stub")', { timeout: 8000 })
  ok(hits.length === 1 && hits[0].searchParams.get('provider') === 'google', 'the click sends the browser to Supabase asking for Google')
  ok(hits[0] && hits[0].searchParams.get('redirect_to') === 'http://localhost:5173', 'and asks to come back to the app: ' + (hits[0] && hits[0].searchParams.get('redirect_to')))
  ok(rpcs.length === 0, 'no username lookup or password call was made')
  ok(errors.length === 0, 'no page errors ' + errors.join('|'))
  await b.close()
  console.log(results.join('\n')); process.exit(failed ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
