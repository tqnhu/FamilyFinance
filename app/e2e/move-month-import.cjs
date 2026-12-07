const { chromium } = require('playwright')
const { withEt, flat } = require('./etshim.cjs')
const fs = require('fs')
const S = process.argv[2], FX = `${S}/fx`
const SB = 'https://jqvdmqnipozgmhecooil.supabase.co', REF = 'jqvdmqnipozgmhecooil'
const now = new Date(), ym = o => new Date(now.getFullYear(), now.getMonth() + o, 1).toLocaleDateString('sv').slice(0, 7)
const P = { user_id: 'p1', family_id: 'f1', display_name: 'Mum', role: 'parent', username: 'mum' }
const cats = [{ id: 'g', name: 'Groceries', emoji: '🛒', budget_cents: 0, archived: false }, { id: 'e', name: 'Eating out', emoji: '🍕', budget_cents: 0, archived: false },
  { id: 't', name: 'Transport', emoji: '🚌', budget_cents: 0, archived: false }, { id: 'o', name: 'Other', emoji: '📦', budget_cents: 0, archived: false }]
const jpegBytes = fs.readFileSync(`${FX}/small.jpg`)
const installDialogs = require('./lib/dialogs.cjs')
const results = []; let failed = false
const ok = (c, m) => { results.push((c ? 'PASS' : 'FAIL') + ': ' + m); if (!c) failed = true }
const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

async function open(path, o = {}) {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 1200 } })
  const log = [], errors = [], dialogs = []; const page = await ctx.newPage()
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/status of [45]\d\d/.test(m.text()) && !/Failed to load resource/.test(m.text())) errors.push(m.text()) })
  await installDialogs(page, { onDialog: d => dialogs.push(d.msg) })
  const sess = { access_token: 'x.y.z', refresh_token: 'r', token_type: 'bearer', expires_in: 36000, expires_at: Math.floor(Date.now() / 1000) + 36000, user: { id: 'p1', email: 'a@b.c', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: now.toISOString() } }
  await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [`sb-${REF}-auth-token`, JSON.stringify(sess)])
  const st = { expenses: [], history: [], existing: [], pastRows: [], failUpload: false, patchResult: null, insertFailFrom: null, inserts: 0, uploads: [] }
  Object.assign(st, o)
  await page.route(SB + '/**', async route => {
    const rq = route.request(), u = new URL(rq.url()), p = u.pathname, m = rq.method()
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    const json = (x, s = 200) => route.fulfill({ status: s, contentType: 'application/json', headers: cors, body: JSON.stringify(x) })
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    if (p.startsWith('/storage/v1/')) {
      if (m === 'POST' && p.startsWith('/storage/v1/object/sign/receipts/')) { log.push({ k: 'sign', path: p.replace('/storage/v1/object/sign/receipts/', '') }); return json({ signedURL: p.replace('/storage/v1', '') + '?token=t' }) }
      if (m === 'GET' && p.startsWith('/storage/v1/object/sign/')) return route.fulfill({ status: 200, contentType: 'image/jpeg', headers: cors, body: jpegBytes })
      if (m === 'POST' && p.startsWith('/storage/v1/object/receipts/')) {
        const path = decodeURIComponent(p.replace('/storage/v1/object/receipts/', '')); const buf = rq.postDataBuffer()
        const a = buf.indexOf(Buffer.from([0xff, 0xd8])), z = buf.lastIndexOf(Buffer.from([0xff, 0xd9]))
        const file = `${S}/up-${st.uploads.length}.jpg`; fs.writeFileSync(file, buf.subarray(a, z + 2)); st.uploads.push({ path, file, ctype: (buf.toString('latin1').match(/Content-Type: ([^\r\n]+)/) || [])[1] })
        log.push({ k: 'upload', path })
        return st.failUpload ? json({ message: 'boom', statusCode: '500', error: 'x' }, 500) : json({ Key: 'receipts/' + path, Id: 'i' })
      }
      if (m === 'DELETE' && p === '/storage/v1/object/receipts') { log.push({ k: 'storage-delete', prefixes: JSON.parse(rq.postData()).prefixes }); return json([]) }
      return json({})
    }
    if (p.startsWith('/rest/v1/rpc/')) return json(p.endsWith('settle_allowance') ? 0 : [])
    if (!p.startsWith('/rest/v1/')) return json({})
    const tb = p.split('/').pop(), q = u.search
    if (m === 'POST') {
      const body = JSON.parse(rq.postData()); log.push({ k: 'POST', tb, body }); st.inserts++
      if (st.insertFailFrom !== null && st.inserts >= st.insertFailFrom) return json({ message: 'insert failed', code: 'XX' }, 500)
      return route.fulfill({ status: 201, headers: cors, body: '' })
    }
    if (m === 'PATCH' || m === 'DELETE') { log.push({ k: m, tb, q, body: rq.postData() ? JSON.parse(rq.postData()) : null }); return json(st.patchResult ?? [{ id: 'ok' }]) }
    if (tb === 'expenses') {
      log.push({ k: 'GET', tb, q })
      if (q.includes('import_batch=not.is.null')) return json(st.pastRows)
      if (q.includes('category_id=not.is.null')) return json(st.history)
      if (q.includes('spent_on=gte') && q.includes('spent_on=lte')) return json(st.existing)
      return json(withEt(st.expenses))
    }
    const map = { categories: cats, members: [P], bills: [], bill_payments: [] }
    let rows = map[tb] || []; const uid = u.searchParams.get('user_id'); if (tb === 'members' && uid) rows = rows.filter(r => 'eq.' + r.user_id === uid)
    const single = (rq.headers()['accept'] || '').includes('vnd.pgrst.object'); return json(single ? (rows[0] ?? null) : rows)
  })
  await page.goto('http://localhost:5173' + path); await page.waitForTimeout(1100)
  return { b, page, log, errors, dialogs, st }
}
const exp = (id, o = {}) => ({ id, family_id: 'f1', member_id: 'p1', category_id: 'g', amount_cents: 1250, note: 'weekly shop', spent_on: `${ym(0)}-03`, bill_id: null, edited_at: null, edited_by: null, receipt_path: null, ...o })
const py = (f, xy = '5,5') => require('child_process').execSync('python3 -c "from PIL import Image; im=Image.open(\'' + f + '\'); print(im.format, im.size[0], im.size[1], im.getpixel((' + xy + ')))"').toString().trim()


const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const monthWord = key => new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, 1).toLocaleDateString('en-IE', { month: 'long', year: 'numeric' })
const k = o => new Date(new Date().getFullYear(), new Date().getMonth() + o, 1).toLocaleDateString('sv').slice(0, 7)
;(async () => {
  const csv = ['Date,Description,Amount', `${k(-1)}-28,Pizzeria Roma,-36.50`, `${k(-1)}-31,Netflix.com,-13.99`.replace('-31,', '-27,'), `${k(0)}-01,Shell Station A10,-61.20`].join('\n')
  const s = await open('/plan?tab=import'), pg = s.page
  await pg.locator('input[type=file]').first().setInputFiles({ name: 'bank.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) }); await pg.waitForTimeout(1200)
  const opts = await pg.getByLabel('Count them in').locator('option').allInnerTexts()
  ok(opts.length === 26 && opts[0] === 'The month of each date, as in the file' && opts[1] === monthWord(k(0)), 'the import offers "as in the file" and this month plus 24 back: ' + opts.length)
  ok(await pg.locator('.imp-row .muted.small').first().innerText().then(t => t.includes(`${k(-1)}-28`) || t.includes(k(0))), 'by default the dates are the file\'s')
  await pg.getByLabel('Count them in').selectOption(k(-3)); await pg.waitForTimeout(300)
  const note = await pg.locator('[role=status]').filter({ hasText: 'move into' }).innerText()
  ok(note.includes('3 of 3 move into') && note.includes(monthWord(k(-3))), 'it says how many move and where: ' + note.replace(/\n/g, ' '))
  const m1 = SHORT[Number(k(-1).slice(5, 7)) - 1], m3 = SHORT[Number(k(-3).slice(5, 7)) - 1]
  const dates = await pg.locator('.imp-row .muted.small').allInnerTexts()
  ok(dates.some(t => t.includes(`28 ${m1}`) && t.includes(`28 ${m3}`) && t.includes('→')) && dates.some(t => t.includes(`1 ${SHORT[Number(k(0).slice(5, 7)) - 1]}`) && t.includes(`1 ${m3}`)), 'each row shows its date change before anything is saved: ' + JSON.stringify(dates.map(t => t.split('\n')[0])))
  ok((await pg.locator('button.primary:has-text("Import")').innerText()).includes(`into ${monthWord(k(-3)).split(' ')[0]}`), 'the Import button names the month: ' + await pg.locator('button.primary:has-text("Import")').innerText())
  await pg.locator('button.primary:has-text("Import")').click(); await pg.waitForTimeout(1200)
  const posted = s.log.filter(l => l.k === 'POST' && l.tb === 'expenses').flatMap(l => l.body)
  ok(posted.length === 3 && posted.map(r => r.spent_on).sort().join() === [`${k(-3)}-01`, `${k(-3)}-27`, `${k(-3)}-28`].join(), 'the expenses are saved with the moved dates: ' + JSON.stringify(posted.map(r => r.spent_on)))
  ok(s.errors.length === 0, 'no page errors ' + s.errors.join('|'))
  await s.b.close()
  console.log(results.join('\n')); console.log(`\n${results.filter(r => r.startsWith('PASS')).length} passed, ${results.filter(r => r.startsWith('FAIL')).length} failed`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.log(results.join('\n')); console.error('CRASH', e); process.exit(1) })
