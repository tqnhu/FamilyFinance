import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { withTags } from '../lib/expenseTags'
import { runBatches } from '../lib/runBatches'
import { euro } from '../lib/money'
import { applyBatches, aiCandidate, blankCandidate, tidyCandidates, undoBatches, type Candidate } from '../lib/tidy'
import { skipKey, readSkipped, writeSkipped } from '../lib/tidySkip'
import { patternFromNote } from '../lib/classify'
import { useRuleActions } from '../lib/rules'
import { activeSubs } from '../lib/subcategories'
import Sheet from '../components/Sheet'
import { useAuth } from '../auth'
import { useSubcategories } from '../lib/subcategories'
import { askAi, AI_MAX_ROWS } from '../lib/aiSuggest'
import { useHistory } from '../lib/useHistory'
import { useRules } from '../lib/rules'
import type { Category, Expense } from '../lib/types'

const LIMIT = 500

type Source = Pick<Expense, 'id' | 'note' | 'amount_cents' | 'spent_on' | 'category_id' | 'tag_ids' | 'annual_fee'> & { subcategory_id?: string | null }
const chipOf = (s: Candidate['source'] | 'mine') => (s === 'mine' ? ['mine', 'Your choice'] : s === 'none' ? ['unsure', 'No suggestion'] : s === 'ai' ? ['ai', 'AI'] : s === 'history' ? ['learned', 'Learned'] : ['rule', 'Rule'])

/** Settings → Configuration → Tidy up Other: move past expenses out of Other with a preview, and undo it straight afterwards. */
export default function TidyUp({ onBack }: { onBack: () => void }) {
  const [cats, setCats] = useState<Category[] | null>(null)
  const [expenses, setExpenses] = useState<Source[] | null>(null)
  const [error, setError] = useState('')
  const [choice, setChoice] = useState<Record<string, boolean>>({})
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<{ moved: Candidate[]; undone: boolean } | null>(null)
  const { history } = useHistory()
  const { rules, reload: reloadRules } = useRules()
  const ruleActions = useRuleActions(reloadRules)
  const { family, member } = useAuth()
  const { subs } = useSubcategories()
  const [aiRows, setAiRows] = useState<Candidate[]>([])
  const [tried, setTried] = useState<Set<string>>(new Set()) // asked about already (even when AI could not place it)
  const [edits, setEdits] = useState<Record<string, { cat?: string; sub?: string | null }>>({}) // categories the person picked on a row
  const [skippedNow, setSkippedNow] = useState<Set<string>>(new Set()) // hidden until this screen is closed
  const [skippedGood, setSkippedGood] = useState<string[]>(() => readSkipped(family?.id ?? ''))
  const [showSkipped, setShowSkipped] = useState(false)
  const [menu, setMenu] = useState<string | null>(null) // the row whose ⋯ menu is open
  const [ruleFor, setRuleFor] = useState<Candidate | null>(null)
  const [ai, setAi] = useState<{ state: 'idle' | 'working' | 'done' | 'error'; message?: string; left?: number }>({ state: 'idle' })

  const other = cats?.find(c => c.name.trim().toLowerCase() === 'other') ?? null

  const load = useCallback(async (c: Category[]) => {
    const o = c.find(x => x.name.trim().toLowerCase() === 'other')
    if (!o) return setExpenses([])
    const { data, error: e } = await supabase.from('expenses').select('id, note, amount_cents, spent_on, category_id, subcategory_id, annual_fee, expense_tags(tag_id)')
      .eq('category_id', o.id).is('bill_id', null).order('spent_on', { ascending: false }).limit(LIMIT)
    if (e) return setError(e.message)
    setExpenses(withTags(data) as unknown as Source[])
  }, [])
  useEffect(() => {
    void supabase.from('categories').select('*').order('name').then(r => {
      if (r.error) return setError(r.error.message)
      const c = (r.data ?? []) as Category[]; setCats(c); void load(c)
    })
  }, [load])

  const found = useMemo(() => (cats && expenses && other ? tidyCandidates(expenses, cats.filter(c => !c.archived), other.id, history, rules) : null), [cats, expenses, other, history, rules])
  const base = useMemo(() => {
    if (!expenses) return []
    const sug = new Map((found?.rows ?? []).map(r => [r.id, r])), viaAi = new Map(aiRows.map(r => [r.id, r]))
    return expenses.map(e => sug.get(e.id) ?? viaAi.get(e.id) ?? blankCandidate(e)).sort((a, b) => b.spent_on.localeCompare(a.spent_on))
  }, [found, aiRows, expenses])
  // what the person picked on a row wins over the suggestion
  const view: (Candidate & { mine: boolean })[] = useMemo(() => base.map(r => {
    const e = edits[r.id]
    if (!e || (e.cat === undefined && e.sub === undefined)) return { ...r, mine: false }
    const cat = e.cat ?? r.categoryId
    return { ...r, categoryId: cat, subId: e.sub !== undefined ? e.sub : e.cat !== undefined && e.cat !== r.categoryId ? null : r.subId, mine: true }
  }), [base, edits])
  const goodSet = useMemo(() => new Set(skippedGood), [skippedGood])
  const rows = view.filter(r => !skippedNow.has(r.id) && !goodSet.has(skipKey(r.note)))
  const hiddenGood = view.filter(r => goodSet.has(skipKey(r.note)))
  const left = base.filter(r => r.source === 'none' && !tried.has(r.id) && !skippedNow.has(r.id) && !goodSet.has(skipKey(r.note))).map(r => expenses!.find(e => e.id === r.id)!)
  const aiAvailable = Boolean(family?.ai_help) && member?.role === 'parent'
  async function suggest() {
    if (!cats || !other) return
    setAi({ state: 'working' })
    const list = left.slice(0, AI_MAX_ROWS)
    const res = await askAi(list.map((e, i) => ({ key: i, note: e.note, cents: e.amount_cents, date: e.spent_on })), cats, subs, other.id)
    if (!res.ok) return setAi({ state: 'error', message: res.message })
    setTried(prev => new Set([...prev, ...list.map(e => e.id)]))
    setAiRows(prev => [...prev, ...[...res.found.values()].map(f => aiCandidate(list[f.key], f.categoryId, f.confidence, f.reason, f.subcategoryId))])
    setAi({ state: 'done', left: res.left })
  }
  const isOn = (r: Candidate & { mine?: boolean }) => Boolean(r.categoryId) && (choice[r.id] ?? (r.mine ? true : r.confidence === 'high')) // the sure ones, and rows you set yourself, start ticked; the others are only offered
  const picked = rows.filter(isOn)
  const catName = (id: string) => cats?.find(c => c.id === id)?.name ?? '?'

  const run = runBatches

  async function move() {
    if (!picked.length || !cats) return
    setBusy(true); setError('')
    const { changed, problem } = await run(applyBatches(picked), picked.length)
    const moved = picked.filter(r => changed.has(r.id))
    setDone(moved.length ? { moved, undone: false } : null)
    if (problem) setError(problem)
    else if (moved.length < picked.length) setError(`${picked.length - moved.length} could not be changed (they may have been changed or removed meanwhile).`)
    setChoice({}); await load(cats); setBusy(false)
  }
  async function undo() {
    if (!done || !cats) return
    setBusy(true); setError('')
    const { changed, problem } = await run(undoBatches(done.moved), done.moved.length)
    if (problem) setError(problem)
    else if (changed.size < done.moved.length) setError(`${done.moved.length - changed.size} could not be put back.`)
    setDone({ moved: done.moved, undone: true }); await load(cats); setBusy(false)
  }

  const pickCat = (id: string, cat: string) => setEdits(e => ({ ...e, [id]: { cat, sub: null } }))
  const pickSub = (id: string, sub: string) => setEdits(e => ({ ...e, [id]: { ...e[id], sub: sub || null } }))
  function skipNow(id: string) { setSkippedNow(x => new Set(x).add(id)); setMenu(null) }
  function skipGood(note: string) {
    const next = Array.from(new Set([...skippedGood, skipKey(note)])).filter(Boolean)
    setSkippedGood(next); writeSkipped(family?.id ?? '', next); setMenu(null)
  }
  function bringBack(key: string) { const next = skippedGood.filter(k => k !== key); setSkippedGood(next); writeSkipped(family?.id ?? '', next) }
  const choosable = (cats ?? []).filter(c => !c.archived && c.id !== other?.id)
  const withCat = rows.filter(r => r.categoryId).length

  return (
    <>
      <div className="row"><button className="link" onClick={onBack}>← Back to Rules</button></div>
      <h2 className="tidy-title">Tidy up Other</h2>

      {done && (
        <section className="card attention" role="status">
          {done.undone
            ? <><h2>Put back</h2><p className="muted small">The {done.moved.length} expenses are in Other again.</p></>
            : <><h2>Moved {done.moved.length} {done.moved.length === 1 ? 'expense' : 'expenses'} out of Other</h2>
              <p className="muted small">Changed your mind? You can undo this right now. Once you leave this screen, change them one by one on Home. They will show as edited by you.</p>
              <button onClick={() => void undo()} disabled={busy}>Undo this move</button></>}
        </section>
      )}
      {error && <p className="error" role="alert">{error}</p>}

      {!cats || !expenses || !found ? (error ? null : <p className="muted center-text">Loading…</p>) : !other ? (
        <section className="card"><p className="muted">You have no category called Other, so there is nothing to tidy.</p></section>
      ) : expenses.length === 0 ? (
        <section className="card"><h2>Nothing in Other</h2><p className="muted">No expenses are filed under Other. Nice and tidy.</p></section>
      ) : (
        <>
          <section className="card">
            <div className="big">{expenses.length}{expenses.length === LIMIT ? '+' : ''}</div>
            <p>{expenses.length === 1 ? 'expense is' : 'expenses are'} in Other. We have a suggestion for <strong>{withCat}</strong>.</p>
            <p className="muted small">The sure ones are ticked. Untick any you disagree with, or pick a category yourself, then press the button. Nothing changes until you do.</p>
            {left.length > 0 && <p className="muted small">{left.length} {left.length === 1 ? 'has' : 'have'} no suggestion. Pick a category below, or make a rule for them in Settings, Configuration and they will appear here.</p>}
            {aiAvailable && left.length > 0 && (
              <div className="ai-bar" role="group" aria-label="AI help">
                <span><strong>✦ AI help</strong><span className="muted small"> Ask for a suggestion for these {left.length}. Only their description, amount and date are sent. Nothing moves until you press Move.</span></span>
                <button className="ai-btn" disabled={ai.state === 'working'} onClick={() => void suggest()}>{ai.state === 'working' ? `Reading ${Math.min(left.length, AI_MAX_ROWS)} rows…` : '✦ Suggest with AI'}</button>
                {ai.state === 'error' && <span className="error small" role="alert">{ai.message}</span>}
              </div>
            )}
            {ai.state === 'done' && <p className="muted small" role="status">✦ AI help read the rest.{ai.left ? ` ${ai.left} could not be placed.` : ''} Sure ones are ticked; the others are offered.</p>}
          </section>

          {rows.length > 0 && (
            <section className="card">
              <div className="btn-row">
                <button onClick={() => setChoice(Object.fromEntries(rows.filter(r => r.categoryId).map(r => [r.id, true])))}>Select all</button>
                <button onClick={() => setChoice(Object.fromEntries(rows.map(r => [r.id, false])))}>Select none</button>
              </div>
              {rows.map(r => {
                const [cls, label] = chipOf(r.mine ? 'mine' : r.source)
                const subOptions = activeSubs(subs, r.categoryId)
                return (
                  <div key={r.id} className={`tidy-row ${isOn(r) ? '' : 'off'}`}>
                    <input type="checkbox" checked={isOn(r)} disabled={!r.categoryId} aria-label={r.categoryId ? `Move ${r.note} (${euro(r.amount_cents)}) to ${catName(r.categoryId)}` : `Move ${r.note} (${euro(r.amount_cents)}): choose a category first`} onChange={e => setChoice(c => ({ ...c, [r.id]: e.target.checked }))} />
                    <span className="tidy-main"><strong className="imp-note">{r.note}</strong><span className="muted small">{r.spent_on} · {euro(r.amount_cents)}</span>
                      <span className="muted small">{r.mine ? 'You chose this.' : r.source === 'ai' ? `AI: ${r.why}` : r.why}</span></span>
                    <span className="tidy-to">
                      <select aria-label={`Category for ${r.note}`} value={r.categoryId} onChange={e => pickCat(r.id, e.target.value)}>
                        {!r.categoryId && <option value="">Choose…</option>}
                        {choosable.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                      {subOptions.length > 0 && (
                        <select aria-label={`Subcategory for ${r.note}`} value={r.subId ?? ''} onChange={e => pickSub(r.id, e.target.value)}>
                          <option value="">No subcategory</option>
                          {subOptions.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
                        </select>
                      )}
                      <span className={`chip-label ${cls}`}>{label}{!r.mine && r.confidence === 'medium' && r.source !== 'none' ? ', maybe' : ''}</span>
                    </span>
                    <span className="tidy-menu">
                      <button type="button" className="tidy-dots" aria-label={`More for ${r.note}`} aria-haspopup="menu" aria-expanded={menu === r.id} onClick={() => setMenu(m => m === r.id ? null : r.id)}>⋯</button>
                      {menu === r.id && (
                        <div className="tidy-pop" role="menu">
                          <button role="menuitem" onClick={() => skipNow(r.id)}>Skip for now</button>
                          <button role="menuitem" onClick={() => skipGood(r.note)}>Skip this shop for good</button>
                          <button role="menuitem" onClick={() => { setRuleFor(r); setMenu(null) }}>Make a rule…</button>
                        </div>
                      )}
                    </span>
                  </div>
                )
              })}
              <button className="primary" disabled={busy || picked.length === 0} onClick={() => void move()}>{busy ? 'Working…' : `Move ${picked.length} ${picked.length === 1 ? 'expense' : 'expenses'}`}</button>
            </section>
          )}

          {skippedGood.length > 0 && (
            <section className="card">
              <div className="row">
                <strong>Skipped for good ({hiddenGood.length})</strong>
                <button className="link" onClick={() => setShowSkipped(v => !v)}>{showSkipped ? 'Hide' : 'Show'}</button>
              </div>
              <p className="muted small">Remembered on this device only. These shops stay out of the list above.</p>
              {showSkipped && skippedGood.map(k => {
                const sample = hiddenGood.find(r => skipKey(r.note) === k)
                return (
                  <div key={k} className="tidy-skipped">
                    <span><strong className="imp-note">{sample?.note ?? k}</strong>{sample && <span className="muted small"> · {hiddenGood.filter(r => skipKey(r.note) === k).length} in Other</span>}</span>
                    <button onClick={() => bringBack(k)} aria-label={`Bring back ${sample?.note ?? k}`}>Bring back</button>
                  </div>
                )
              })}
            </section>
          )}
        </>
      )}

      {ruleFor && cats && <RuleSheet row={ruleFor} cats={choosable} subs={subs} onClose={() => setRuleFor(null)}
        onSave={async (pattern, category_id, subcategory_id) => {
          const err = await ruleActions.add({ pattern, min_cents: null, max_cents: null, category_id, subcategory_id, tag_id: null, annual_fee: false })
          if (err) return err
          setRuleFor(null); await load(cats); return null
        }} />}
    </>
  )
}

function RuleSheet({ row, cats, subs, onClose, onSave }: { row: Candidate; cats: Category[]; subs: ReturnType<typeof useSubcategories>['subs']; onClose: () => void; onSave: (pattern: string, cat: string, sub: string | null) => Promise<string | null> }) {
  const [pattern, setPattern] = useState(patternFromNote(row.note) ?? row.note.toLowerCase())
  const [cat, setCat] = useState(row.categoryId || '')
  const [sub, setSub] = useState(row.subId ?? '')
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const options = activeSubs(subs, cat)
  return (
    <Sheet title="Make a rule" onClose={onClose}>
      <p className="muted small">Any expense whose note contains this text goes to the category you pick. It also applies to future imports.</p>
      <label>Note contains<input value={pattern} onChange={e => setPattern(e.target.value)} /></label>
      <label>Category
        <select value={cat} onChange={e => { setCat(e.target.value); setSub('') }}>
          <option value="">Choose…</option>
          {cats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      {options.length > 0 && <label>Subcategory
        <select value={sub} onChange={e => setSub(e.target.value)}>
          <option value="">No subcategory</option>
          {options.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
      </label>}
      {err && <p className="error" role="alert">{err}</p>}
      <button className="primary" disabled={busy || !cat || !pattern.trim()} onClick={async () => { setBusy(true); setErr(''); const e = await onSave(pattern.trim(), cat, sub || null); if (e) { setErr(e); setBusy(false) } }}>{busy ? 'Saving…' : 'Save rule'}</button>
    </Sheet>
  )
}
