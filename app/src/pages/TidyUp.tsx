import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { withTags } from '../lib/expenseTags'
import { runBatches } from '../lib/runBatches'
import { euro } from '../lib/money'
import { applyBatches, aiCandidate, tidyCandidates, undoBatches, type Candidate } from '../lib/tidy'
import { useAuth } from '../auth'
import { useSubcategories } from '../lib/subcategories'
import { askAi, AI_MAX_ROWS } from '../lib/aiSuggest'
import { useHistory } from '../lib/useHistory'
import { useRules } from '../lib/rules'
import type { Category, Expense } from '../lib/types'

const LIMIT = 500

type Source = Pick<Expense, 'id' | 'note' | 'amount_cents' | 'spent_on' | 'category_id' | 'tag_ids' | 'annual_fee'>
const chipOf = (s: Candidate['source']) => (s === 'ai' ? ['ai', 'AI'] : s === 'history' ? ['learned', 'Learned'] : ['rule', 'Rule'])

/** Settings → Configuration → Tidy up Other: move past expenses out of Other with a preview, and undo it straight afterwards. */
export default function TidyUp({ onBack }: { onBack: () => void }) {
  const [cats, setCats] = useState<Category[] | null>(null)
  const [expenses, setExpenses] = useState<Source[] | null>(null)
  const [error, setError] = useState('')
  const [choice, setChoice] = useState<Record<string, boolean>>({})
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<{ moved: Candidate[]; undone: boolean } | null>(null)
  const { history } = useHistory()
  const { rules } = useRules()
  const { family, member } = useAuth()
  const { subs } = useSubcategories()
  const [aiRows, setAiRows] = useState<Candidate[]>([])
  const [tried, setTried] = useState<Set<string>>(new Set()) // asked about already (even when AI could not place it)
  const [ai, setAi] = useState<{ state: 'idle' | 'working' | 'done' | 'error'; message?: string; left?: number }>({ state: 'idle' })

  const other = cats?.find(c => c.name.trim().toLowerCase() === 'other') ?? null

  const load = useCallback(async (c: Category[]) => {
    const o = c.find(x => x.name.trim().toLowerCase() === 'other')
    if (!o) return setExpenses([])
    const { data, error: e } = await supabase.from('expenses').select('id, note, amount_cents, spent_on, category_id, annual_fee, expense_tags(tag_id)')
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
  const rows = useMemo(() => [...(found?.rows ?? []), ...aiRows.filter(r => expenses?.some(e => e.id === r.id))].sort((a, b) => b.spent_on.localeCompare(a.spent_on)), [found, aiRows, expenses])
  const left = (found?.left ?? []).filter(e => !tried.has(e.id))
  const aiAvailable = Boolean(family?.ai_help) && member?.role === 'parent'
  async function suggest() {
    if (!cats || !other) return
    setAi({ state: 'working' })
    const list = left.slice(0, AI_MAX_ROWS)
    const res = await askAi(list.map((e, i) => ({ key: i, note: e.note, cents: e.amount_cents, date: e.spent_on })), cats, subs, other.id)
    if (!res.ok) return setAi({ state: 'error', message: res.message })
    setTried(prev => new Set([...prev, ...list.map(e => e.id)]))
    setAiRows(prev => [...prev, ...[...res.found.values()].map(f => aiCandidate(list[f.key], f.categoryId, f.confidence, f.reason))])
    setAi({ state: 'done', left: res.left })
  }
  const isOn = (r: Candidate) => choice[r.id] ?? r.confidence === 'high' // the sure ones are ticked to start with, the others only offered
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
            <p>{expenses.length === 1 ? 'expense is' : 'expenses are'} in Other. We have a suggestion for <strong>{rows.length}</strong>.</p>
            <p className="muted small">The sure ones are ticked. Untick any you disagree with, then press the button. Nothing changes until you do.</p>
            {left.length > 0 && <p className="muted small">{left.length} {left.length === 1 ? 'has' : 'have'} no suggestion. Make a rule for them in Settings, Configuration and they will appear here.</p>}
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
                <button onClick={() => setChoice(Object.fromEntries(rows.map(r => [r.id, true])))}>Select all</button>
                <button onClick={() => setChoice(Object.fromEntries(rows.map(r => [r.id, false])))}>Select none</button>
              </div>
              {rows.map(r => {
                const [cls, label] = chipOf(r.source)
                return (
                  <label key={r.id} className={`tidy-row ${isOn(r) ? '' : 'off'}`}>
                    <input type="checkbox" checked={isOn(r)} aria-label={`Move ${r.note} (${euro(r.amount_cents)}) to ${catName(r.categoryId)}`} onChange={e => setChoice(c => ({ ...c, [r.id]: e.target.checked }))} />
                    <span className="tidy-main"><strong className="imp-note">{r.note}</strong><span className="muted small">{r.spent_on} · {euro(r.amount_cents)}</span>
                      <span className="muted small">{r.source === 'ai' ? `AI: ${r.why}` : r.why}</span></span>
                    <span className="tidy-to"><strong>{catName(r.categoryId)}</strong><span className={`chip-label ${cls}`}>{label}{r.confidence === 'medium' ? ', maybe' : ''}</span></span>
                  </label>
                )
              })}
              <button className="primary" disabled={busy || picked.length === 0} onClick={() => void move()}>{busy ? 'Working…' : `Move ${picked.length} ${picked.length === 1 ? 'expense' : 'expenses'}`}</button>
            </section>
          )}
        </>
      )}
    </>
  )
}
