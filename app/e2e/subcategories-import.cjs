const { chromium } = require('playwright')
const { withEt, flat } = require('./etshim.cjs')
const fs = require('fs')
const S = process.argv[2], FX = `${S}/fx`
const SB = 'https://jqvdmqnipozgmhecooil.supabase.co', REF = 'jqvdmqnipozgmhecooil'
const now = new Date(), ym = o => new Date(now.getFullYear(), now.getMonth() + o, 1).toLocaleDateString('sv').slice(0, 7)
const P = { user_id: 'p1', family_id: 'f1', display_name: 'Mum', role: 'parent', username: 'mum' }
const cats = [{ id: 'g', name: 'Groceries', emoji: '🛒', budget_cents: 0, archived: false }, { id: 'e', name: 'Eating out', emoji: '🍕', budget_cents: 0, archived: false },
  { id: 't', name: 'Transport', emoji: '🚌', budget_cents: 0, archived: false }, { id: 'o', name: 'Other', emoji: '📦', budget_cents: 0, archived: false }, { id: 'h', name: 'Home & bills', emoji: '🏠', budget_cents: 30000, archived: false }]
const subs = [{ id: 'se', category_id: 'h', name: 'Electricity', budget_cents: 9000, archived: false }, { id: 'si', category_id: 'h', name: 'Internet', budget_cents: 4500, archived: false }, { id: 'so', category_id: 'h', name: 'Old supplier', budget_cents: 0, archived: true }, { id: 'sb', category_id: 'g', name: 'Bakery', budget_cents: 0, archived: false }]
const rules = [{ id: 'r1', pattern: 'edf energie', min_cents: null, max_cents: null, category_id: 'h', subcategory_id: 'se', tag_id: null, annual_fee: false, status: 'on' }, { id: 'r2', pattern: 'vieille regle', min_cents: null, max_cents: null, category_id: 'h', subcategory_id: 'so', tag_id: null, annual_fee: false, status: 'on' }]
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
    const map = { categories: cats, subcategories: subs, classification_rules: rules, members: [P], bills: [], bill_payments: [] }
    let rows = map[tb] || []; const uid = u.searchParams.get('user_id'); if (tb === 'members' && uid) rows = rows.filter(r => 'eq.' + r.user_id === uid)
    const single = (rq.headers()['accept'] || '').includes('vnd.pgrst.object'); return json(single ? (rows[0] ?? null) : rows)
  })
  await page.goto('http://localhost:5173' + path); await page.waitForTimeout(1100)
  return { b, page, log, errors, dialogs, st }
}
const exp = (id, o = {}) => ({ id, family_id: 'f1', member_id: 'p1', category_id: 'g', amount_cents: 1250, note: 'weekly shop', spent_on: `${ym(0)}-03`, bill_id: null, edited_at: null, edited_by: null, receipt_path: null, ...o })
const py = (f, xy = '5,5') => require('child_process').execSync('python3 -c "from PIL import Image; im=Image.open(\'' + f + '\'); print(im.format, im.size[0], im.size[1], im.getpixel((' + xy + ')))"').toString().trim()


const k = o => new Date(new Date().getFullYear(), new Date().getMonth() + o, 1).toLocaleDateString('sv').slice(0, 7)
;(async () => {
  const csv = ['Date,Description,Amount', `${k(-1)}-05,PRLV EDF ENERGIE,-110.00`, `${k(-1)}-06,PRLV FREE MOBILE,-45.00`, `${k(-1)}-07,CARTE LIDL 0412,-23.40`, `${k(-1)}-08,VIEILLE REGLE SA,-12.00`, `${k(-1)}-09,Boulangerie Paul,-4.50`].join('\n')
  const s = await open('/plan?tab=import'), pg = s.page
  await pg.locator('input[type=file]').first().setInputFiles({ name: 'bank.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) }); await pg.waitForSelector('.imp-row'); await pg.waitForTimeout(800)
  const rowOf = t => pg.locator(`.imp-row:has-text("${t}")`)
  const subSel = t => rowOf(t).locator('select[aria-label^="Subcategory for"]')
  ok(await rowOf('EDF').locator('select[aria-label^="Category for"]').inputValue() === 'h' && await subSel('EDF').inputValue() === 'se', 'a rule fills the category and the subcategory (Home & bills, Electricity)')
  ok(await subSel('FREE MOBILE').count() === 0 || await subSel('FREE MOBILE').inputValue() === '', 'a row with no rule starts without a subcategory')
  ok(await subSel('VIEILLE').count() === 0 || await subSel('VIEILLE').inputValue() === '', 'a rule pointing to an archived subcategory does not apply it')
  const opts = await subSel('EDF').locator('option').allInnerTexts()
  ok(JSON.stringify(opts) === JSON.stringify(['No subcategory', 'Electricity', 'Internet']), 'the choices are the category\'s active subcategories: ' + JSON.stringify(opts))
  // Free mobile: choose Home & bills, then Internet
  await rowOf('FREE MOBILE').locator('select[aria-label^="Category for"]').selectOption('h')
  await subSel('FREE MOBILE').selectOption('si')
  ok(await subSel('FREE MOBILE').inputValue() === 'si', 'a subcategory can be picked once the category is')
  // Lidl: Groceries -> Bakery, then change the category: the subcategory resets
  await rowOf('LIDL').locator('select[aria-label^="Category for"]').selectOption('g')
  await subSel('LIDL').selectOption('sb')
  await rowOf('LIDL').locator('select[aria-label^="Category for"]').selectOption('t')
  ok(await subSel('LIDL').count() === 0, 'a category with no subcategories shows no choice')
  await rowOf('LIDL').locator('select[aria-label^="Category for"]').selectOption('g')
  ok(await subSel('LIDL').inputValue() === '', 'changing the category resets the subcategory')
  await rowOf('EDF').locator('select[aria-label^="Category for"]').selectOption('g'); await rowOf('EDF').locator('select[aria-label^="Category for"]').selectOption('h')
  ok(await subSel('EDF').inputValue() === '', 'and a rule\'s subcategory is not re-applied after the person changed the category')
  await subSel('EDF').selectOption('se')
  await pg.screenshot({ path: `${S}/ui/subcategories-import.png`, fullPage: true })
  await pg.locator('button.primary:has-text("Import")').click(); await pg.waitForTimeout(1500)
  const posted = s.log.filter(l => l.k === 'POST' && l.tb === 'expenses').flatMap(l => l.body)
  const by = n => posted.find(r => r.note.includes(n))
  ok(posted.length === 5 && posted.every(r => 'subcategory_id' in r), 'every row of the request has the same fields (a missing one would become null): ' + posted.length)
  ok(by('EDF').subcategory_id === 'se' && by('FREE MOBILE').subcategory_id === 'si' && by('LIDL').subcategory_id === null && by('VIEILLE').subcategory_id === null && by('Boulangerie').subcategory_id === null, 'the subcategories are saved with the expenses: ' + JSON.stringify(posted.map(r => [r.note, r.subcategory_id])))
  const rule = s.log.filter(l => l.k === 'POST' && l.tb === 'classification_rules').map(l => l.body)
  ok(rule.some(r => r.pattern.includes('free') && r.category_id === 'h' && r.subcategory_id === 'si'), 'the remembered rule for the Free Mobile description includes its subcategory: ' + JSON.stringify(rule.map(r => [r.pattern, r.category_id, r.subcategory_id])))
  ok(s.errors.length === 0, 'no page errors ' + s.errors.join('|'))
  await s.b.close()
  console.log(results.join('\n')); console.log(`\n${results.filter(r => r.startsWith('PASS')).length} passed, ${results.filter(r => r.startsWith('FAIL')).length} failed`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.log(results.join('\n')); console.error('CRASH', e); process.exit(1) })
