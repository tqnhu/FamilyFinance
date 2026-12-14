import { Fragment, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { filterBySearch } from '../lib/search'
import SearchToggle from './SearchToggle'
import { supabase } from '../lib/supabase'
import { euro, today as todayIso } from '../lib/money'
import { NO_TAG, bulkMessage, chunk, usedTagIds, visibleExpenses } from '../lib/expense'
import { dateProblem, describeShift, groupBy, monthChoices, monthName, planMoves, shortDate, type Move } from '../lib/moveMonth'
import { addTagToMany, removeTagFromMany } from '../lib/expenseTags'
import { useTags } from '../lib/tags'
import type { Category, Expense } from '../lib/types'
import Sheet from './Sheet'
import TagPicker from './TagPicker'
import { useConfirm } from './Confirm'
import { friendlyDate } from '../lib/dates'

type Props = {
  /** Every expense of the month being viewed (the list decides what to show). */
  expenses: Expense[]
  cats: Category[]
  title: string
  nameOf: (id: string) => string
  canEdit: (x: Expense) => boolean
  onEdit: (x: Expense) => void
  /** Called after a bulk change so the screen reloads. */
  onChanged: () => void
  /** Shows the list in groups (the subcategories of a category): each expense's group, the group names, and the order they go in. */
  groups?: { of: (x: Expense) => string; label: (key: string) => string; order: string[] }
}

const PAGE = 30

export default function ExpenseList({ expenses, cats, title, nameOf, canEdit, onEdit, onChanged, groups }: Props) {
  const { tags, create: createTag, reload: reloadTags } = useTags()
  const [filter, setFilter] = useState('')
  const [boxKey, setBoxKey] = useState(0) // changing it empties and closes the search box
  const [query, setQuery] = useState('') // the search box: kept when stepping between months
  const [showAll, setShowAll] = useState(false)
  const [selecting, setSelecting] = useState(false)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [sheet, setSheet] = useState(false)
  const [moveSheet, setMoveSheet] = useState(false)
  const [undo, setUndo] = useState<Move[]>([])
  const [status, setStatus] = useState('')

  const pickTag = (id: string) => { setFilter(id); setShowAll(false); setPicked(new Set()) }
  const catOf = (id: string | null) => cats.find(c => c.id === id)
  const tagName = (id: string | null | undefined) => (id ? tags.find(t => t.id === id)?.name : undefined)

  const used = useMemo(() => usedTagIds(expenses), [expenses])
  const offered = tags.filter(t => used.has(t.id) || t.id === filter)
  // The filter survives stepping between months (a month with none of that tag just shows an empty list, with a "Show all" link).
  // It only resets if the tag itself is gone.
  const active = filter === '' || filter === NO_TAG || tags.some(t => t.id === filter) ? filter : ''
  const shown = useMemo(() => {
    const list = filterBySearch(visibleExpenses(expenses, active), query)
    if (!groups) return list
    const rank = (x: Expense) => { const i = groups.order.indexOf(groups.of(x)); return i < 0 ? groups.order.length : i }
    return [...list].sort((a, b) => rank(a) - rank(b)) // a stable sort: newest first stays inside each group
  }, [expenses, active, groups, query])
  const shownTotal = shown.reduce((s, x) => s + x.amount_cents, 0)
  const selectable = (x: Expense) => canEdit(x) && !x.bill_id // bill payments are changed on the Plan page
  const selectableShown = shown.filter(selectable)
  const rows = showAll || selecting ? shown : shown.slice(0, PAGE)

  function toggle(id: string) {
    setPicked(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n })
  }
  function stopSelecting() { setSelecting(false); setPicked(new Set()); setSheet(false) }

  async function apply(tagId: string | null) {
    const ids = [...picked]
    // tagId null = take all their tags off; otherwise the tag is added (a tag they already have is left alone)
    const r = tagId ? await addTagToMany(ids, tagId) : await removeTagFromMany(ids)
    const updated = r.n, problem = r.error ?? ''
    setStatus(problem
      ? `Stopped after ${updated} of ${ids.length}: ${problem}`
      : bulkMessage(ids.length, updated, tagId ? tags.find(t => t.id === tagId)?.name ?? '' : null))
    stopSelecting(); void reloadTags(); onChanged()
  }

  /** Moves the picked expenses to a month (or all to one date). One request per date; each request touches at most 100 rows. */
  async function applyMove(key: string, oneDate: string | undefined) {
    const items = expenses.filter(x => picked.has(x.id))
    const moves = planMoves(items, key, todayIso(), oneDate)
    const done: Move[] = []
    let problem = ''
    for (const [to, ids] of groupBy(moves, m => m.to)) {
      for (const part of chunk(ids, 100)) {
        // .select() says how many rows really changed: the database skips what you may not edit
        const { data, error } = await supabase.from('expenses').update({ spent_on: to }).in('id', part).select('id')
        if (error) { problem = error.message; break }
        for (const row of data ?? []) { const m = moves.find(x => x.id === row.id); if (m) done.push(m) }
      }
      if (problem) break
    }
    setMoveSheet(false); stopSelecting()
    setUndo(done)
    setStatus(problem
      ? `Moved ${done.length} of ${moves.length} before an error: ${problem}`
      : done.length === 0 ? 'Nothing was moved: they are already there.'
      : `Moved ${done.length} ${done.length === 1 ? 'expense' : 'expenses'} to ${oneDate ? shortDate(oneDate) : monthName(key)}.`)
    onChanged()
  }

  async function undoMove() {
    const back = undo; setUndo([])
    let n = 0, problem = ''
    for (const [from, ids] of groupBy(back, m => m.from)) {
      for (const part of chunk(ids, 100)) {
        const { data, error } = await supabase.from('expenses').update({ spent_on: from }).in('id', part).select('id')
        if (error) { problem = error.message; break }
        n += data?.length ?? 0
      }
      if (problem) break
    }
    setStatus(problem ? `Put back ${n} of ${back.length} before an error: ${problem}` : `Put back ${n} ${n === 1 ? 'expense' : 'expenses'}.`)
    onChanged()
  }

  return (
    <>
    {tags.length > 0 && (
      <section className="card home-tags" aria-label="Tags">
        <h2>Tags</h2>
        <div className="chips">
          <button type="button" className={`chip ${active === '' ? 'on' : ''}`} aria-pressed={active === ''} onClick={() => pickTag('')}>All</button>
          {offered.map(t => <button type="button" key={t.id} className={`chip ${active === t.id ? 'on' : ''}`} aria-pressed={active === t.id} onClick={() => pickTag(t.id)}>#{t.name}{t.archived ? ' (archived)' : ''}</button>)}
          <button type="button" className={`chip ${active === NO_TAG ? 'on' : ''}`} aria-pressed={active === NO_TAG} onClick={() => pickTag(NO_TAG)}>No tag</button>
        </div>
      </section>
    )}
    <section className="card">
      <div className="titlerow"><h2>{title}</h2>{!groups && <SearchToggle key={boxKey} onQuery={q => { setQuery(q); setShowAll(false); setPicked(new Set()) }} />}</div>

      {selectableShown.length > 0 && (
        <div className="listbar">
          <button className={selecting ? 'primary' : ''} onClick={() => (selecting ? stopSelecting() : setSelecting(true))}>{selecting ? 'Done' : 'Select'}</button>
        </div>
      )}

      {status && <p className="status" role="status">{status} {undo.length > 0 && <button className="link small" onClick={() => void undoMove()}>Undo</button>} <button className="link small" onClick={() => { setStatus(''); setUndo([]) }}>dismiss</button></p>}

      {query.trim() !== '' && (
        <p className="searchinfo" role="status"><span>{shown.length} {shown.length === 1 ? 'expense' : 'expenses'} · {euro(shownTotal)}</span>
          <button className="link small" onClick={() => { setQuery(''); setBoxKey(k => k + 1) }}>Clear</button></p>
      )}

      {active !== '' && (
        <p className="muted small">
          {active === NO_TAG ? 'Without a tag' : `#${tagName(active) ?? ''}`}: <strong>{shown.length} {shown.length === 1 ? 'expense' : 'expenses'} · {euro(shownTotal)}</strong>
          {' '}<button className="link small" onClick={() => setFilter('')}>Show all</button>
        </p>
      )}

      {selecting && (
        <div className="btn-row">
          <button onClick={() => setPicked(new Set(selectableShown.map(x => x.id)))}>Select all {selectableShown.length}</button>
          <button onClick={() => setPicked(new Set())} disabled={picked.size === 0}>Select none</button>
        </div>
      )}
      {!selecting && shown.length > 0 && <p className="muted small">Tap an expense to fix a mistake.</p>}
      {shown.length === 0 && <p className="muted">{query.trim() !== '' ? `Nothing matches “${query.trim()}” this month.` : active === '' ? 'No expenses yet.' : 'Nothing here for this month.'}</p>}

      {rows.map((x, i) => {
        const g = groups?.of(x)
        const head = groups && g !== undefined && (i === 0 || groups.of(rows[i - 1]) !== g)
        const can = selectable(x)
        const open = selecting ? (can ? () => toggle(x.id) : undefined) : (can ? () => onEdit(x) : undefined)
        const isPicked = picked.has(x.id)
        const label = `${x.note || catOf(x.category_id)?.name || 'expense'}, ${euro(x.amount_cents)}`
        return (
          <Fragment key={x.id}>
          {head && <div className="grouphead" role="heading" aria-level={3}><span>{groups!.label(g!)}</span><span className="muted">{euro(shown.filter(y => groups!.of(y) === g).reduce((a, y) => a + y.amount_cents, 0))}</span></div>}
          <div className={`row item ${open ? 'tappable' : ''} ${selecting && isPicked ? 'picked' : ''}`}
            role={open ? (selecting ? 'checkbox' : 'button') : undefined} aria-checked={open && selecting ? isPicked : undefined} tabIndex={open ? 0 : undefined}
            aria-label={open ? (selecting ? `Select ${label}` : `Edit ${label}${x.receipt_path ? ', has a receipt photo' : ''}`) : undefined}
            onClick={open} onKeyDown={e => { if (open && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open() } }}>
            {selecting && <span className="pick" aria-hidden>{!can ? '' : isPicked ? '☑' : '☐'}</span>}
            <div className="grow">
              <div>{catOf(x.category_id)?.emoji ?? '📦'} {x.note || catOf(x.category_id)?.name || 'Expense'}{x.receipt_path && <span title="Has a receipt photo" aria-hidden> 📎</span>}</div>
              <div className="muted small">{friendlyDate(x.spent_on)} · {nameOf(x.member_id)}
                {x.edited_at && <span className="tag">edited{x.edited_by ? ` by ${nameOf(x.edited_by)}` : ''}</span>}
                {x.bill_id && <span className="tag">{x.monthly_fee ? 'monthly bill' : 'bill'}</span>}
                {x.annual_fee && <span className="tag" title="Not counted as monthly spending">annual fee</span>}
                {(x.tag_ids ?? []).map(id => tagName(id) && <span key={id} className="tag tagname">#{tagName(id)}</span>)}</div>
            </div>
            <div className="right"><strong>{euro(x.amount_cents)}</strong>{open && !selecting && <span className="muted small"> ✎</span>}</div>
          </div>
          </Fragment>
        )
      })}
      {query.trim() !== '' && !groups && <Link className="searchall" to={`/search?q=${encodeURIComponent(query.trim())}`}>Search all months for “{query.trim()}” ›</Link>}
      {!showAll && !selecting && shown.length > PAGE && <button className="link" onClick={() => setShowAll(true)}>Show all {shown.length}</button>}

      {selecting && (
        <div className="actionbar" role="region" aria-label="Bulk actions">
          <span><strong>{picked.size}</strong> selected</span>
          <button className="primary" disabled={picked.size === 0} onClick={() => setSheet(true)}>🏷 Tag…</button>
          <button disabled={picked.size === 0} onClick={() => setMoveSheet(true)}>📅 Move to month…</button>
          <button onClick={stopSelecting}>Cancel</button>
        </div>
      )}

      {moveSheet && <BulkMoveSheet items={expenses.filter(x => picked.has(x.id))} onClose={() => setMoveSheet(false)} onApply={applyMove} />}
      {sheet && <BulkTagSheet count={picked.size} tags={tags} onCreate={createTag} onClose={() => setSheet(false)} onApply={apply} />}
    </section>
    </>
  )
}

function BulkTagSheet({ count, tags, onCreate, onClose, onApply }: {
  count: number; tags: ReturnType<typeof useTags>['tags']; onCreate: ReturnType<typeof useTags>['create']; onClose: () => void; onApply: (tagId: string | null) => Promise<void>
}) {
  const { confirm } = useConfirm()
  const [tag, setTag] = useState('')
  const [busy, setBusy] = useState(false)
  const run = async (id: string | null) => { setBusy(true); try { await onApply(id) } finally { setBusy(false) } }
  return (
    <Sheet title={`Tag ${count} ${count === 1 ? 'expense' : 'expenses'}`} onClose={onClose}>
      <TagPicker tags={tags} value={tag} onChange={setTag} onCreate={onCreate} label="Add a tag, or make a new one" />
      <button className="primary" disabled={!tag || busy} onClick={() => void run(tag)}>{busy ? 'Saving…' : 'Add tag'}</button>
      <button disabled={busy} onClick={async () => { if (await confirm({ title: `Remove all tags from ${count} ${count === 1 ? 'expense' : 'expenses'}?`, action: 'Remove tags', danger: true })) void run(null) }}>Remove all their tags instead</button>
    </Sheet>
  )
}

const PAST = 6

/** Several expenses to one month: each keeps its own day, or all get one date. */
function BulkMoveSheet({ items, onClose, onApply }: { items: Expense[]; onClose: () => void; onApply: (key: string, oneDate: string | undefined) => Promise<void> }) {
  const today = todayIso()
  const all = useMemo(() => monthChoices(today), [today])
  const [key, setKey] = useState(all[1]?.key ?? all[0].key)
  const [more, setMore] = useState(false)
  const [one, setOne] = useState(false)
  const [date, setDate] = useState(`${all[1]?.key ?? all[0].key}-01`)
  const [busy, setBusy] = useState(false)
  const shownMonths = more ? all : all.slice(0, PAST)
  const moves = planMoves(items, key, today, one ? date : undefined)
  const problem = one ? dateProblem(date, key, today) : null
  const total = moves.reduce((s, m) => s + (items.find(x => x.id === m.id)?.amount_cents ?? 0), 0)
  const examples = moves.slice(0, 3).map(m => describeShift(m.from, m.to)).join(', ')
  const run = async () => { setBusy(true); try { await onApply(key, one ? date : undefined) } finally { setBusy(false) } }
  return (
    <Sheet title={`Move ${items.length} ${items.length === 1 ? 'expense' : 'expenses'} to…`} onClose={onClose}>
      <p className="muted small">Each one keeps its day. If the month is shorter, the last day is used. Not later than today.</p>
      <div className="chips" role="group" aria-label="Month">
        {shownMonths.map(c => (
          <button type="button" key={c.key} className={`chip ${key === c.key ? 'on' : ''}`} aria-pressed={key === c.key}
            onClick={() => { setKey(c.key); if (!date.startsWith(c.key)) setDate(`${c.key}-01`) }}>{key === c.key ? '✓ ' : ''}{c.label}</button>
        ))}
        {!more && all.length > PAST && <button type="button" className="chip" onClick={() => setMore(true)}>Earlier…</button>}
      </div>
      <label className="check"><input type="checkbox" checked={one} onChange={e => { setOne(e.target.checked); setDate(prev => (prev.startsWith(key) ? prev : `${key}-01`)) }} /> Use one date for all (otherwise each keeps its day)</label>
      {one && <label>Date<input type="date" value={date} min={`${key}-01`} max={today} onChange={e => setDate(e.target.value)} /></label>}
      {problem
        ? <p className="error small" role="alert">{problem}</p>
        : moves.length === 0
          ? <p className="muted small" role="status">Nothing to move: they are all there already.</p>
          : <p className="status small" role="status">{moves.length} {moves.length === 1 ? 'expense' : 'expenses'} ({euro(total)}) move to <strong>{monthName(key)}</strong>: {examples}{moves.length > 3 ? ` and ${moves.length - 3} more` : ''}.</p>}
      <button type="button" className="primary" disabled={busy || moves.length === 0 || Boolean(problem)} onClick={() => void run()}>
        {busy ? 'Moving…' : `Move ${moves.length} ${moves.length === 1 ? 'expense' : 'expenses'} to ${monthName(key).split(' ')[0]}`}
      </button>
    </Sheet>
  )
}
