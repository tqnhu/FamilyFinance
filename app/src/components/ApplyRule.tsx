import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { withTags } from '../lib/expenseTags'
import { euro } from '../lib/money'
import { applyRuleBatches, ruleTargets, undoRuleBatches, type RuleLike, type Target } from '../lib/ruleApply'
import { runBatches } from '../lib/runBatches'
import { useSubcategories } from '../lib/subcategories'
import { useTags } from '../lib/tags'
import type { Category, Expense } from '../lib/types'
import Sheet from './Sheet'

const LIMIT = 1000 // the latest expenses looked through

/**
 * Right after a rule is saved: the earlier expenses it matches and would change, to tick and apply (or leave alone),
 * with an undo straight afterwards. Nothing changes until the person presses the button.
 */
export default function ApplyRule({ rule, cats, onClose }: { rule: RuleLike; cats: Category[]; onClose: () => void }) {
  const { subs } = useSubcategories()
  const { tags } = useTags()
  const [found, setFound] = useState<Target[] | null>(null)
  const [looked, setLooked] = useState(0)
  const [choice, setChoice] = useState<Record<string, boolean>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState<{ moved: Target[]; undone: boolean } | null>(null)

  useEffect(() => {
    let alive = true
    void supabase.from('expenses').select('id, note, amount_cents, spent_on, category_id, subcategory_id, annual_fee, expense_tags(tag_id)')
      .is('bill_id', null).order('spent_on', { ascending: false }).limit(LIMIT).then(r => {
        if (!alive) return
        if (r.error) return setError(r.error.message)
        const rows = withTags(r.data) as unknown as Expense[]
        setLooked(rows.length); setFound(ruleTargets(rows, rule))
      })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const catName = (id: string | null) => cats.find(c => c.id === id)?.name ?? 'No category'
  const subName = (id: string | null) => subs.find(x => x.id === id)?.name
  const tagName = (id: string | null) => tags.find(t => t.id === id)?.name
  const isOn = (t: Target) => choice[t.id] ?? true
  const picked = (found ?? []).filter(isOn)
  const changeText = (t: Target) => {
    const parts: string[] = []
    if (t.prev.category_id !== t.categoryId) parts.push(`${catName(t.prev.category_id)} → ${catName(t.categoryId)}${t.subcategoryId ? ` › ${subName(t.subcategoryId)}` : ''}`)
    else if (t.subcategoryId !== t.prev.subcategory_id) parts.push(`${catName(t.categoryId)}: ${subName(t.prev.subcategory_id) ?? 'no subcategory'} → ${subName(t.subcategoryId) ?? 'no subcategory'}`)
    if (t.tagId) parts.push(`adds #${tagName(t.tagId) ?? 'tag'}`)
    if (t.annualFee) parts.push('becomes an annual fee')
    return parts.join(' · ')
  }

  async function apply() {
    if (!picked.length) return
    setBusy(true); setError('')
    const { changed, problem } = await runBatches(applyRuleBatches(picked), picked.length)
    const moved = picked.filter(t => changed.has(t.id))
    setDone(moved.length ? { moved, undone: false } : null)
    if (problem) setError(problem)
    else if (moved.length < picked.length) setError(`${picked.length - moved.length} could not be changed (they may have been changed or removed meanwhile).`)
    setBusy(false)
  }
  async function undo() {
    if (!done) return
    setBusy(true); setError('')
    const { changed, problem } = await runBatches(undoRuleBatches(done.moved), done.moved.length)
    if (problem) setError(problem)
    else if (changed.size < done.moved.length) setError(`${done.moved.length - changed.size} could not be put back.`)
    setDone({ moved: done.moved, undone: true }); setBusy(false)
  }
  const list = useMemo(() => found ?? [], [found])

  return (
    <Sheet title="Apply this rule to earlier expenses?" onClose={onClose}>
      {error && <p className="error" role="alert">{error}</p>}
      {done ? (
        <div role="status">
          {done.undone
            ? <p><strong>Put back.</strong> The {done.moved.length} {done.moved.length === 1 ? 'expense is' : 'expenses are'} as they were.</p>
            : <><p><strong>Changed {done.moved.length} {done.moved.length === 1 ? 'expense' : 'expenses'}.</strong></p>
              <p className="muted small">Changed your mind? You can undo this right now. Once you close this, change them one by one on Home.</p>
              <button type="button" onClick={() => void undo()} disabled={busy}>Undo this change</button></>}
          <button type="button" className="primary" onClick={onClose}>Done</button>
        </div>
      ) : found === null ? (error ? null : <p className="muted">Looking through your earlier expenses…</p>) : list.length === 0 ? (
        <>
          <p>None of your earlier expenses would change.</p>
          <p className="muted small">The rule works for new expenses and imports from now on.</p>
          <button type="button" className="primary" onClick={onClose}>OK</button>
        </>
      ) : (
        <>
          <p><strong>{list.length}</strong> earlier {list.length === 1 ? 'expense matches' : 'expenses match'} "{rule.pattern}" and would change. Tick the ones to change. Nothing changes until you press the button.</p>
          <div className="btn-row">
            <button type="button" onClick={() => setChoice(Object.fromEntries(list.map(t => [t.id, true])))}>Select all</button>
            <button type="button" onClick={() => setChoice(Object.fromEntries(list.map(t => [t.id, false])))}>Select none</button>
          </div>
          <div className="applylist">
            {list.map(t => (
              <label key={t.id} className={`tidy-row ${isOn(t) ? '' : 'off'}`}>
                <input type="checkbox" checked={isOn(t)} aria-label={`Change ${t.note} (${euro(t.amount_cents)}) on ${t.spent_on}`} onChange={e => setChoice(c => ({ ...c, [t.id]: e.target.checked }))} />
                <span className="tidy-main"><strong className="imp-note">{t.note}</strong><span className="muted small">{t.spent_on} · {euro(t.amount_cents)}</span><span className="muted small">{changeText(t)}</span></span>
              </label>
            ))}
          </div>
          {looked >= LIMIT && <p className="muted small">Only your latest {LIMIT} expenses were looked through.</p>}
          <button type="button" className="primary" disabled={busy || picked.length === 0} onClick={() => void apply()}>{busy ? 'Working…' : `Change ${picked.length} ${picked.length === 1 ? 'expense' : 'expenses'}`}</button>
        </>
      )}
    </Sheet>
  )
}
