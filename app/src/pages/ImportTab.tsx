import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth'
import { euro } from '../lib/money'
import {
  buildHistory, decodeCsv, detectDateOrder, detectMapping, detectSign, looksAnnual, markDuplicates, parseCsv, readExpenses,
  type DateOrder, type Mapping, type Table,
} from '../lib/csv'
import type { Category } from '../lib/types'
import { useTags } from '../lib/tags'
import { describeShift, monthChoices, monthName, moveToMonth } from '../lib/moveMonth'
import { today as todayIso } from '../lib/money'
import TagsPicker from '../components/TagsPicker'
import { MAX_TAGS } from '../lib/expenseTags'
import { classify, patternFromNote } from '../lib/classify'
import { useRules, useRuleActions } from '../lib/rules'
import { activeSubs, useSubcategories } from '../lib/subcategories'
import { useWide } from '../lib/media'
import { askAi, AI_MAX_ROWS, type AiSuggestion } from '../lib/aiSuggest'
import { useConfirm } from '../components/Confirm'

type Edit = { selected?: boolean; cat?: string | null; annual?: boolean; sub?: string; ai?: boolean }
type Past = { batch: string; count: number; total: number; first: string; last: string; created: string }
const CHUNK = 200

export default function ImportTab() {
  const { confirm } = useConfirm()
  const { member, family } = useAuth()
  const wide = useWide()
  const [cats, setCats] = useState<Category[]>([])
  const [fileName, setFileName] = useState('')
  const [table, setTable] = useState<Table | null>(null)
  const [mapping, setMapping] = useState<Mapping | null>(null)
  const [dateOrder, setDateOrder] = useState<DateOrder>('dmy')
  const [expensesAre, setExpensesAre] = useState<'negative' | 'positive'>('negative')
  const [history, setHistory] = useState<Map<string, Map<string, number>>>(new Map())
  const [existing, setExisting] = useState<{ spent_on: string; amount_cents: number }[]>([])
  const [edits, setEdits] = useState<Record<number, Edit>>({})
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<{ count: number; batch: string; remembered: number } | null>(null)
  const [past, setPast] = useState<Past[]>([])
  const [tagIds, setTagIds] = useState<string[]>([])
  const [onlyUnsure, setOnlyUnsure] = useState(false)
  const [monthKey, setMonthKey] = useState('') // '' = each row keeps the date in the file; otherwise every row moves into this month
  const [aiSug, setAiSug] = useState<Map<number, AiSuggestion>>(new Map()) // by row line: what the AI proposed (nothing is applied until accepted, except the sure ones, which start accepted)
  const [ai, setAi] = useState<{ state: 'idle' | 'working' | 'done' | 'error'; message?: string; left?: number }>({ state: 'idle' })
  const [remember, setRemember] = useState(true) // turn the categories the person changes into rules
  const { rules, reload: reloadRules } = useRules()
  const { subs } = useSubcategories()
  const subOk = useMemo(() => new Map(subs.filter(x => !x.archived).map(x => [x.id, x.category_id])), [subs]) // id -> its category; an archived subcategory is never applied
  const ruleActions = useRuleActions(reloadRules)
  const { tags, create: createTag } = useTags()
  const input = useRef<HTMLInputElement>(null)

  const activeCats = useMemo(() => cats.filter(c => !c.archived), [cats])
  const otherCat = activeCats.find(c => c.name.trim().toLowerCase() === 'other')?.id ?? null

  async function loadPast() {
    const { data, error } = await supabase.from('expenses').select('import_batch, amount_cents, spent_on, created_at').not('import_batch', 'is', null).order('created_at', { ascending: false }).limit(1000)
    if (error) return // keep the list we had: a failed load is not "no imports"
    const by = new Map<string, Past>()
    for (const r of data ?? []) {
      const p = by.get(r.import_batch) ?? { batch: r.import_batch, count: 0, total: 0, first: r.spent_on, last: r.spent_on, created: r.created_at }
      p.count++; p.total += r.amount_cents
      if (r.spent_on < p.first) p.first = r.spent_on
      if (r.spent_on > p.last) p.last = r.spent_on
      by.set(r.import_batch, p)
    }
    setPast([...by.values()].sort((a, b) => b.created.localeCompare(a.created)))
  }

  useEffect(() => {
    void supabase.from('categories').select('*').order('name').then(r => setCats((r.data ?? []) as Category[]))
    // what the family has already categorised teaches the suggestions
    void supabase.from('expenses').select('note, category_id').not('category_id', 'is', null).order('spent_on', { ascending: false }).limit(1000)
      .then(r => setHistory(buildHistory(r.data ?? [])))
    void loadPast()
  }, [])

  async function chooseFile(file: File | undefined) {
    if (!file) return
    setMsg(''); setDone(null); setEdits({}); setMonthKey(''); setAiSug(new Map()); setAi({ state: 'idle' })
    if (file.size > 5 * 1024 * 1024) return setMsg('That file is over 5 MB. Export a shorter period from your bank.')
    const t = parseCsv(decodeCsv(await file.arrayBuffer()))
    if (!t.headers.length || !t.rows.length) { setTable(null); return setMsg('No rows were found in that file. Is it a CSV export from your bank?') }
    const m = detectMapping(t)
    setFileName(file.name); setTable(t); setMapping(m)
    setDateOrder(detectDateOrder(t.rows.map(r => r[m.date] ?? '')))
    setExpensesAre(detectSign(t, m))
  }

  const read = useMemo(() => (table && mapping && mapping.date >= 0 && mapping.amount >= 0 && mapping.description >= 0
    ? readExpenses(table, mapping, { dateOrder, expensesAre }) : null), [table, mapping, dateOrder, expensesAre])

  // the rows with the dates they will be saved with: the file's, or moved into the chosen month (same day, last day if shorter, never after today)
  const moved = useMemo(() => (read ? read.rows.map(r => ({ ...r, original: r.date, date: monthKey ? moveToMonth(r.date, monthKey, todayIso()) : r.date })) : null), [read, monthKey])
  // only look for already-entered duplicates inside the file's date range
  const range = useMemo(() => (moved?.length ? [moved.reduce((a, r) => (r.date < a ? r.date : a), moved[0].date), moved.reduce((a, r) => (r.date > a ? r.date : a), moved[0].date)] : null), [moved])
  useEffect(() => {
    if (!range) return setExisting([])
    void supabase.from('expenses').select('spent_on, amount_cents').gte('spent_on', range[0]).lte('spent_on', range[1]).limit(1000).then(r => setExisting(r.data ?? []))
  }, [range])

  const rows = useMemo(() => {
    if (!moved) return []
    const dups = markDuplicates(moved, existing)
    return moved.map((r, i) => {
      const sug = classify(r.note, history, cats, { rules, cents: r.cents })
      const e = edits[r.line] ?? {}
      const hint = looksAnnual(r.note) // the description says "annual", "yearly" and so on: ticked to start with, the person decides
      const chosen = e.cat !== undefined // the person has picked a category themselves
      const baseNeeds = !chosen && (!sug || sug.confidence !== 'high')
      const a = baseNeeds ? aiSug.get(r.line) : undefined // the AI only helps rows nothing else could place
      const aiOn = Boolean(a) && (e.ai ?? a!.confidence === 'high') // sure ones start accepted; the others wait for a click
      const cat = chosen ? e.cat : aiOn ? a!.categoryId : (sug?.categoryId ?? otherCat)
      // the subcategory: the person's pick, else the rule's (only while the category is the rule's). A pick that does not belong to the category is dropped.
      const wanted = e.sub !== undefined ? e.sub : aiOn ? a!.subcategoryId ?? '' : (!chosen && sug?.source === 'rule' ? sug.subcategoryId ?? '' : '')
      const subId = wanted && subOk.get(wanted) === cat ? wanted : null
      return { ...r, dup: dups[i], suggested: sug, cat, selected: e.selected ?? !dups[i], annual: e.annual ?? (sug?.annualFee ?? hint), hint: hint && !sug?.annualFee, tagId: sug?.tagId ?? null, subId, subPicked: e.sub !== undefined, chosen, ai: a ?? null, aiOn, aiTaken: e.ai === true, needsYou: baseNeeds && !aiOn }
    })
  }, [moved, existing, history, cats, edits, otherCat, rules, subOk, aiSug])

  const chosen = rows.filter(r => r.selected)
  const sorted = rows.filter(r => !r.needsYou).length
  const shownRows = onlyUnsure ? rows.filter(r => r.needsYou || r.chosen) : rows // rows you have just settled stay put, so the list does not jump under your finger
  const missing = chosen.filter(r => !r.cat).length
  const total = chosen.reduce((s, r) => s + r.cents, 0)
  const annualChosen = chosen.filter(r => r.annual)
  const annualTotal = annualChosen.reduce((s, r) => s + r.cents, 0)
  const setEdit = (line: number, e: Edit) => setEdits(prev => ({ ...prev, [line]: { ...prev[line], ...e } }))

  const needHelp = rows.filter(r => r.needsYou && !r.chosen && r.note.trim())
  const aiAvailable = Boolean(family?.ai_help) && member?.role === 'parent'
  async function suggest() {
    setAi({ state: 'working' })
    const res = await askAi(needHelp.slice(0, AI_MAX_ROWS).map(r => ({ key: r.line, note: r.note, cents: r.cents, date: r.date })), cats, subs)
    if (!res.ok) return setAi({ state: 'error', message: res.message })
    setAiSug(res.found); setAi({ state: 'done', left: res.left })
  }
  const aiRows = rows.filter(r => r.ai)
  const aiWaiting = aiRows.filter(r => !r.aiOn)
  const acceptAll = () => setEdits(prev => { const n = { ...prev }; for (const r of aiRows) n[r.line] = { ...n[r.line], ai: true }; return n })

  async function doImport() {
    if (!member || !chosen.length || missing) return
    setBusy(true); setMsg('')
    const batch = crypto.randomUUID()
    const anyAnnual = chosen.some(r => r.annual)
    const anySub = chosen.some(r => r.subId)
    let n = 0
    for (let i = 0; i < chosen.length; i += CHUNK) {
      const tagRows: { expense_id: string; tag_id: string }[] = []
      const part = chosen.slice(i, i + CHUNK).map(r => {
        const id = crypto.randomUUID() // chosen here so the tags can point at the expense
        for (const t of [...new Set([...(r.tagId ? [r.tagId] : []), ...tagIds])].slice(0, MAX_TAGS)) tagRows.push({ expense_id: id, tag_id: t })
        return {
        id, family_id: member.family_id, member_id: member.user_id, category_id: r.cat, amount_cents: r.cents,
        note: r.note, spent_on: r.date, import_batch: batch,
        // Every row of one request must have the same fields: a field missing from some rows is sent to the database as null, not as its default.
        ...(anyAnnual ? { annual_fee: Boolean(r.annual) } : {}),
        ...(anySub ? { subcategory_id: r.subId } : {}),
      } })
      let { error } = await supabase.from('expenses').insert(part)
      if (!error && tagRows.length) ({ error } = await supabase.from('expense_tags').insert(tagRows))
      if (error) {
        setBusy(false); void loadPast()
        return setMsg(`Imported ${n} of ${chosen.length} before an error: ${error.message}. Use "Undo" on the import below to remove those, then try again.`)
      }
      n += part.length
    }
    // The categories the person changed from the suggestion become rules (parents only reach this screen), one per shop.
    let remembered = 0
    if (remember) {
      const seen = new Map<string, { cat: string; sub: string | null } | null>() // pattern -> what to remember, or null when the file disagrees with itself
      for (const r of chosen) {
        const catPicked = r.chosen && r.cat && r.suggested?.categoryId !== r.cat
        const subPicked = r.subPicked && r.subId && r.subId !== (r.suggested?.subcategoryId ?? null)
        if (!r.cat || !(catPicked || subPicked || r.aiTaken)) continue
        const p = r.suggested?.source === 'keyword' && r.suggested.matched ? r.suggested.matched : patternFromNote(r.note); if (!p || rules.some(x => x.pattern === p && x.min_cents === null && x.max_cents === null)) continue
        const now = { cat: r.cat, sub: r.subId }
        const before = seen.get(p)
        seen.set(p, seen.has(p) && (before === null || before!.cat !== now.cat || before!.sub !== now.sub) ? null : now)
      }
      for (const [p, v] of seen) {
        if (v && !(await ruleActions.add({ pattern: p, min_cents: null, max_cents: null, category_id: v.cat, subcategory_id: v.sub, tag_id: null, annual_fee: false }))) remembered++
      }
    }
    setBusy(false); setDone({ count: n, batch, remembered }); setTable(null); setMapping(null); setEdits({}); void loadPast()
    if (input.current) input.current.value = ''
  }

  async function undo(p: { batch: string; count: number }) {
    if (!(await confirm({ title: `Remove all ${p.count} expenses from this import?`, body: 'Any you edited since will be removed too.', action: 'Remove them', danger: true }))) return
    const { error } = await supabase.from('expenses').delete().eq('import_batch', p.batch)
    if (error) return setMsg(error.message)
    if (done?.batch === p.batch) setDone(null)
    void loadPast()
  }

  const chipOf = (r: (typeof rows)[number]) => {
    const [cls, label] = r.chosen ? ['mine', 'Your choice'] : r.aiOn ? ['ai', 'AI'] : r.suggested ? (r.suggested.source === 'history' ? ['learned', 'Learned'] : ['rule', 'Rule']) : ['unsure', 'Unsure']
    return <span className={`chip-label ${cls}`}>{label}</span>
  }
  const nameOfCat = (id: string) => { const c = cats.find(x => x.id === id); return c ? `${c.emoji} ${c.name}` : '?' }
  /** Under a row: why the AI chose it, and for a suggestion that is not accepted yet, what it proposed and a button. */
  const aiLine = (r: (typeof rows)[number]) => r.ai && !r.chosen && (
    <span className="ai-line">
      <span className="muted small">{r.aiOn ? '' : `AI suggests ${nameOfCat(r.ai.categoryId)}${r.ai.subcategoryId ? ` › ${subs.find(x => x.id === r.ai!.subcategoryId)?.name ?? ''}` : ''} (${r.ai.confidence}). `}{r.ai.reason}</span>
      {!r.aiOn && <button className="link small" onClick={() => setEdit(r.line, { ai: true })}>Accept</button>}
      {r.aiOn && r.ai.confidence === 'high' && <button className="link small" onClick={() => setEdit(r.line, { ai: false })}>Not this</button>}
    </span>
  )
  const colName = (i: number) => (table?.headers[i] || `Column ${i + 1}`)
  const select = (label: string, value: number | null, set: (v: number | null) => void, optional = false) => (
    <label>{label}
      <select value={value ?? -1} onChange={e => set(Number(e.target.value) < 0 ? null : Number(e.target.value))}>
        {optional ? <option value={-1}>None</option> : value === null || value < 0 ? <option value={-1}>Choose…</option> : null}
        {table!.headers.map((_, i) => <option key={i} value={i}>{colName(i)}</option>)}
      </select>
    </label>
  )

  return (
    <>
      <section className="card">
        <h2>Import from your bank</h2>
        <p className="muted small">Download a CSV export from your online banking, then choose it here. You review everything before anything is added. The file is read on your phone and never uploaded anywhere.</p>
        <input ref={input} type="file" accept=".csv,.txt,text/csv,text/plain" hidden onChange={e => void chooseFile(e.target.files?.[0])} />
        <button className="primary" onClick={() => input.current?.click()}>📄 Choose a CSV file</button>
        {msg && <p className="error">{msg}</p>}
      </section>

      {done && (
        <section className="card attention">
          <h2>✅ Imported {done.count} expenses</h2>
          <p className="muted small">They are on your Home screen under their dates.{done.remembered > 0 ? ` ${done.remembered} of your category choices ${done.remembered === 1 ? 'was' : 'were'} saved as ${done.remembered === 1 ? 'a rule' : 'rules'} (Settings, Configuration).` : ''}</p>
          <button onClick={() => undo({ batch: done.batch, count: done.count })}>Undo this import</button>
        </section>
      )}

      {table && mapping && (
        <section className="card">
          <h2>{fileName}</h2>
          <p className="muted small">{table.rows.length} rows{table.headerless ? ', no header row (the first line is a transaction and is included)' : ''}. Check that we found the right columns:</p>
          {select('Date', mapping.date < 0 ? null : mapping.date, v => setMapping({ ...mapping, date: v ?? -1 }))}
          {select('Amount', mapping.amount < 0 ? null : mapping.amount, v => setMapping({ ...mapping, amount: v ?? -1 }))}
          {select('Description', mapping.description < 0 ? null : mapping.description, v => setMapping({ ...mapping, description: v ?? -1 }))}
          {select('Debit/credit column (only if your bank has one, like Af/Bij)', mapping.direction, v => setMapping({ ...mapping, direction: v }), true)}
          <div className="btn-row">
            <label style={{ flex: 1 }}>Dates are
              <select value={dateOrder} onChange={e => setDateOrder(e.target.value as DateOrder)}><option value="dmy">day first (31/12/2026)</option><option value="mdy">month first (12/31/2026)</option></select>
            </label>
            {mapping.direction === null && (
              <label style={{ flex: 1 }}>Money out is
                <select value={expensesAre} onChange={e => setExpensesAre(e.target.value as 'negative' | 'positive')}><option value="negative">negative (−12.50)</option><option value="positive">positive (12.50)</option></select>
              </label>
            )}
          </div>
          {!read && <p className="error">Choose the date, amount and description columns to continue.</p>}
          {read && read.rows.length > 0 && (
            <>
              <label>Count them in
                <select value={monthKey} onChange={e => setMonthKey(e.target.value)}>
                  <option value="">The month of each date, as in the file</option>
                  {monthChoices(todayIso()).map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
                </select>
              </label>
              {monthKey && <p className="status small" role="status">{moved!.filter(r => r.original !== r.date).length} of {read.rows.length} move into <strong>{monthName(monthKey)}</strong>. Each keeps its day; a day that does not exist in {monthName(monthKey).split(' ')[0]} becomes the last one, and nothing goes past today. Check the new dates below, then import.</p>}
            </>
          )}
          {read && (
            <p className="muted small">
              {read.rows.length} expenses found{read.skipped.income ? ` · ${read.skipped.income} incoming payments skipped` : ''}
              {read.skipped.unreadable ? ` · ${read.skipped.unreadable} rows could not be read` : ''}{read.truncated ? ' · only the first 2,000 are shown' : ''}
            </p>
          )}
        </section>
      )}

      {rows.length > 0 && (() => {
        const head = (
          <>
            <p className="sorted" role="status"><strong>{sorted} of {rows.length}</strong> sorted automatically{rows.length - sorted > 0 ? <>, <b>{rows.length - sorted} need you</b></> : ''}.</p>
          {aiAvailable && needHelp.length > 0 && ai.state !== 'done' && (
            <div className="ai-bar" role="group" aria-label="AI help">
              <span><strong>✦ AI help</strong><span className="muted small"> {needHelp.length} {needHelp.length === 1 ? 'row needs' : 'rows need'} you. Only their description, amount and date are sent. Nothing is changed until you accept.</span></span>
              <button className="ai-btn" disabled={ai.state === 'working'} onClick={() => void suggest()}>{ai.state === 'working' ? `Reading ${Math.min(needHelp.length, AI_MAX_ROWS)} rows…` : '✦ Suggest with AI'}</button>
              {ai.state === 'error' && <span className="error small" role="alert">{ai.message}</span>}
            </div>
          )}
          {aiAvailable && ai.state === 'done' && (
            <div className="ai-bar" role="status">
              <span><strong>✦ {aiRows.length} {aiRows.length === 1 ? 'suggestion' : 'suggestions'}</strong><span className="muted small"> {aiRows.length - aiWaiting.length} sure {aiRows.length - aiWaiting.length === 1 ? 'one is' : 'ones are'} already accepted, {aiWaiting.length} wait for you.{ai.left ? ` ${ai.left} left for you to choose.` : ''}</span></span>
              {aiWaiting.length > 0 && <button className="ai-btn" onClick={acceptAll}>Accept all {aiRows.length}</button>}
            </div>
          )}
          {family?.ai_help === false && member?.role === 'parent' && rows.length - sorted > 0 && <p className="muted small">AI help can suggest categories for the rows that need you. Parents can turn it on in Settings, Family.</p>}
          {rows.length - sorted > 0 && (
            <div className="seg small-seg" role="group" aria-label="Which rows to show">
              <button aria-pressed={!onlyUnsure} className={!onlyUnsure ? 'on' : ''} onClick={() => setOnlyUnsure(false)}>All {rows.length}</button>
              <button aria-pressed={onlyUnsure} className={onlyUnsure ? 'on' : ''} onClick={() => setOnlyUnsure(true)}>Needs you {rows.length - sorted}</button>
            </div>
          )}
          <div className="btn-row">
            <button onClick={() => setEdits(Object.fromEntries(rows.map(r => [r.line, { ...edits[r.line], selected: true }])))}>Select all</button>
            <button onClick={() => setEdits(Object.fromEntries(rows.map(r => [r.line, { ...edits[r.line], selected: false }])))}>Select none</button>
          </div>
          </>
        )
        const foot = (
          <>
          <TagsPicker tags={tags} value={tagIds} onChange={setTagIds} onCreate={createTag} label="Tag all these expenses (optional, up to 5), e.g. a holiday statement" />
          <label className="annual-opt">
            <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} />
            <span>Remember the categories and subcategories I choose here<small className="muted"> Only for descriptions where I change the suggestion. You can review them in Settings, Configuration.</small></span>
          </label>
          {annualChosen.length > 0 && (
            <p className="muted small" role="status">{annualChosen.length} marked as {annualChosen.length === 1 ? 'an annual fee' : 'annual fees'} ({euro(annualTotal)}): kept out of monthly spending, budgets and the breakdown. You can change this later by editing the expense.</p>
          )}
          {missing > 0 && <p className="error">{missing} selected {missing === 1 ? 'expense needs' : 'expenses need'} a category.</p>}
          <button className="primary" disabled={busy || !chosen.length || missing > 0} onClick={doImport}>
            {busy ? 'Importing…' : `Import ${chosen.length} ${chosen.length === 1 ? 'expense' : 'expenses'} (${euro(total)})${monthKey ? ` into ${monthName(monthKey).split(' ')[0]}` : ''}`}
          </button>
          <p className="muted small">The next import gets smarter: categories you choose now are remembered for similar descriptions.</p>
          </>
        )
        const dupCount = rows.filter(r => r.dup).length
        return wide ? (
          <div className="imp-wide">
            <section className="card imp-table" aria-label="Rows to import">
              <h2>{fileName || 'Review'}</h2>
              {head}
              <div className="imp-trow imp-thead" aria-hidden><span /><span>Date</span><span>Description</span><span className="num">Amount</span><span>Category</span><span>Subcategory</span><span>Annual</span><span>Status</span></div>
              {shownRows.map(r => (
                <div key={r.line} className={`imp-trow ${r.selected ? '' : 'off'}`}>
                  <input type="checkbox" checked={r.selected} aria-label={`Import ${r.note || 'row'} on ${r.date}`} onChange={e => setEdit(r.line, { selected: e.target.checked })} />
                  <span className="imp-date">{r.date}{r.original !== r.date && <small className="muted"> was {r.original}</small>}</span>
                  <span className="imp-note" title={r.note}>{r.note || '(no description)'}{aiLine(r)}</span>
                  <strong className="num">{euro(r.cents)}</strong>
                  <select aria-label={`Category for ${r.note || 'row'}`} value={r.cat ?? ''} onChange={e => setEdit(r.line, { cat: e.target.value || null, sub: undefined })}>
                    <option value="">Choose…</option>
                    {activeCats.map(c => <option key={c.id} value={c.id}>{c.emoji} {c.name}</option>)}
                  </select>
                  {activeSubs(subs, r.cat).length > 0 ? (
                    <select aria-label={`Subcategory for ${r.note || 'row'}`} value={r.subId ?? ''} onChange={e => setEdit(r.line, { sub: e.target.value })}>
                      <option value="">None</option>
                      {activeSubs(subs, r.cat).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
                    </select>
                  ) : <span className="muted" aria-hidden>–</span>}
                  <label className="imp-annual">
                    <input type="checkbox" checked={r.annual} aria-label={`Annual fee: ${r.note || 'row'} on ${r.date}`} onChange={e => setEdit(r.line, { annual: e.target.checked })} />
                    {r.hint && edits[r.line]?.annual === undefined && <span className="muted small" title="The description looks like a yearly fee">looks yearly</span>}
                  </label>
                  <span className="imp-status" title={r.chosen ? '' : r.aiOn ? r.ai!.reason : r.suggested ? r.suggested.why : 'Nothing matched. Check the category.'}>
                    {chipOf(r)}
                    {r.dup && <span className="tag warn">duplicate</span>}
                  </span>
                </div>
              ))}
            </section>
            <aside className="imp-aside">
              <section className="card">
                <h2>Summary</h2>
                <div className="row"><span>Rows in the file</span><strong>{rows.length}</strong></div>
                <div className="row"><span>Will be imported</span><strong>{chosen.length}</strong></div>
                <div className="row muted"><span>Possible duplicates</span><span>{dupCount}</span></div>
                <div className="row item"><span>Total</span><strong>{euro(total)}</strong></div>
              </section>
              <section className="card">
                {foot}
              </section>
            </aside>
          </div>
        ) : (
          <section className="card">
            <h2>Review</h2>
            {head}
          <div className="imp-list">
            {shownRows.map(r => (
              <div key={r.line} className={`imp-row ${r.selected ? '' : 'off'}`}>
                <input type="checkbox" checked={r.selected} aria-label={`Import ${r.note || 'row'} on ${r.date}`} onChange={e => setEdit(r.line, { selected: e.target.checked })} />
                <div className="imp-main">
                  <div className="imp-note">{r.note || '(no description)'}</div>
                  <div className="muted small">{r.original !== r.date ? describeShift(r.original, r.date) : r.date}{r.dup && <span className="tag warn">possible duplicate</span>}</div>
                  <span className="imp-why">
                    {chipOf(r)}
                    <span className="muted small">{r.chosen || r.ai ? '' : r.suggested ? r.suggested.why : 'Nothing matched. Check the category.'}</span>
                    {aiLine(r)}
                  </span>
                  <label className="imp-annual">
                    <input type="checkbox" checked={r.annual} aria-label={`Annual fee: ${r.note || 'row'} on ${r.date}`} onChange={e => setEdit(r.line, { annual: e.target.checked })} />
                    <span>Annual fee{r.hint && edits[r.line]?.annual === undefined ? ' (looks like one)' : ''}</span>
                  </label>
                </div>
                <div className="imp-side">
                  <strong>{euro(r.cents)}</strong>
                  <select aria-label={`Category for ${r.note || 'row'}`} value={r.cat ?? ''} onChange={e => setEdit(r.line, { cat: e.target.value || null, sub: undefined })}>
                    <option value="">Choose…</option>
                    {activeCats.map(c => <option key={c.id} value={c.id}>{c.emoji} {c.name}</option>)}
                  </select>
                  {activeSubs(subs, r.cat).length > 0 && (
                    <select aria-label={`Subcategory for ${r.note || 'row'}`} value={r.subId ?? ''} onChange={e => setEdit(r.line, { sub: e.target.value })}>
                      <option value="">No subcategory</option>
                      {activeSubs(subs, r.cat).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
                    </select>
                  )}
                </div>
              </div>
            ))}
          </div>
            {foot}
          </section>
        )
      })()}

      {past.length > 0 && (
        <section className="card">
          <h2>Past imports</h2>
          {past.map(p => (
            <div key={p.batch} className="row item">
              <div>
                <div>{new Date(p.created).toLocaleDateString('en-IE', { day: 'numeric', month: 'short', year: 'numeric' })} · {p.count} expenses</div>
                <div className="muted small">{p.first} to {p.last} · {euro(p.total)}</div>
              </div>
              <button className="link small" onClick={() => undo(p)}>Undo</button>
            </div>
          ))}
        </section>
      )}
    </>
  )
}
