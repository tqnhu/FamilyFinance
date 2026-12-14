import { Fragment, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { WITH_TAGS, withTags } from '../lib/expenseTags'
import { euro } from '../lib/money'
import { isSeparateBill } from '../lib/expense'
import { monthName } from '../lib/moveMonth'
import { filterBySearch, parseQuery } from '../lib/search'
import type { Category, Expense, Member } from '../lib/types'
import SearchToggle from '../components/SearchToggle'
import { friendlyDate } from '../lib/dates'

const CAP = 1000

/** Splits a note around the words searched for, so the matches can be marked. */
function marked(note: string, words: string[]) {
  const text = note || ''
  const plain = text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  if (plain.length !== text.length) return text // accents that change the length: skip the marks
  const spans: [number, number][] = []
  for (const w of words.filter(Boolean)) { let i = plain.indexOf(w); while (i >= 0) { spans.push([i, i + w.length]); i = plain.indexOf(w, i + w.length) } }
  if (!spans.length) return text
  spans.sort((a, b) => a[0] - b[0])
  const out: React.ReactNode[] = []; let at = 0
  for (const [a, b] of spans) { if (b <= at) continue; const s = Math.max(a, at); out.push(text.slice(at, s), <mark key={s}>{text.slice(s, b)}</mark>); at = b }
  out.push(text.slice(at))
  return out.map((n, i) => <Fragment key={i}>{n}</Fragment>)
}

/** Search over every month: notes and amounts, grouped by month. Yearly bills and annual fees are left out unless asked for. */
export default function SearchAll() {
  const [params, setParams] = useSearchParams()
  const [query, setQueryState] = useState(params.get('q') ?? '')
  const [rows, setRows] = useState<Expense[] | null>(null)
  const [cats, setCats] = useState<Category[]>([])
  const [people, setPeople] = useState<Member[]>([])
  const [error, setError] = useState('')
  const [yearly, setYearly] = useState(false)
  const [closed, setClosed] = useState<Set<string>>(new Set())

  useEffect(() => {
    let alive = true
    Promise.all([
      supabase.from('expenses').select(WITH_TAGS).order('spent_on', { ascending: false }).order('created_at', { ascending: false }).limit(CAP),
      supabase.from('categories').select('*').order('name'),
      supabase.from('members').select('*'),
    ]).then(([e, c, m]) => {
      if (!alive) return
      if (e.error) { setError(e.error.message); return }
      setRows(withTags(e.data) as unknown as Expense[]); setCats((c.data ?? []) as Category[]); setPeople((m.data ?? []) as Member[])
    })
    return () => { alive = false }
  }, [])

  const setQuery = (q: string) => { setQueryState(q); setParams(q.trim() ? { q: q.trim() } : {}, { replace: true }) }
  const q = parseQuery(query)
  const hits = useMemo(() => {
    if (!rows) return []
    let r = filterBySearch(rows, query)
    if (!yearly) r = r.filter(x => !isSeparateBill(x))
    return r
  }, [rows, query, yearly])
  const groups = useMemo(() => {
    const m = new Map<string, Expense[]>()
    for (const x of hits) { const k = x.spent_on.slice(0, 7); m.set(k, [...(m.get(k) ?? []), x]) }
    return [...m.entries()]
  }, [hits])
  const total = hits.reduce((s, x) => s + x.amount_cents, 0)
  const asked = query.trim() !== ''
  const nameOf = (id: string) => people.find(p => p.user_id === id)?.display_name ?? '—'
  const catOf = (id: string | null) => cats.find(c => c.id === id)
  const capped = (rows?.length ?? 0) >= CAP
  const oldest = rows && rows.length ? rows[rows.length - 1].spent_on : ''

  return (
    <div className="searchpage">
      <div className="titlerow" style={{ justifyContent: 'space-between' }}><h1 style={{ fontSize: '1.3rem', margin: 0 }}>Search</h1><Link to="/" className="link">✕ Close</Link></div>
      <div className="titlerow"><SearchToggle key="all" initial={params.get('q') ?? ''} onQuery={setQuery} label="Search all months" /></div>
      <div className="searchpage-filters">
        <button type="button" className={`chip ${yearly ? 'on' : ''}`} aria-pressed={yearly} onClick={() => setYearly(v => !v)}>Include yearly bills</button>
      </div>

      {error && <p className="error">Could not search: {error}</p>}
      {!error && !rows && <p className="muted center-text">Loading…</p>}
      {rows && !asked && <p className="muted">Type something to search every month.</p>}
      {rows && asked && (
        hits.length === 0 ? <p className="muted">Nothing matches{query.trim() ? ` “${query.trim()}”` : ''}.</p> : (
          <>
            <section className="card searchsum">
              <p className="muted small">All time · {groups.length} {groups.length === 1 ? 'month' : 'months'} · {hits.length} {hits.length === 1 ? 'expense' : 'expenses'}</p>
              <div className="big">{euro(total)}</div>
              <p className="muted small">{euro(Math.round(total / groups.length))} a month on average (months with a match)</p>
            </section>
            {groups.map(([key, list]) => {
              const open = !closed.has(key)
              return (
                <section className="card" key={key}>
                  <button type="button" className="searchgroup" aria-expanded={open} onClick={() => setClosed(c => { const n = new Set(c); if (n.has(key)) n.delete(key); else n.add(key); return n })}>
                    <strong>{monthName(key)}</strong>
                    <span className="muted small">{list.length} {list.length === 1 ? 'expense' : 'expenses'} · <strong>{euro(list.reduce((s, x) => s + x.amount_cents, 0))}</strong> {open ? '⌃' : '⌄'}</span>
                  </button>
                  {open && list.map(x => (
                    <div className="row item" key={x.id}>
                      <div className="grow">
                        <div>{catOf(x.category_id)?.emoji ?? '📦'} {marked(x.note, q.words) || catOf(x.category_id)?.name || 'Expense'}</div>
                        <div className="muted small">{friendlyDate(x.spent_on)} · {catOf(x.category_id)?.name ?? 'Other'} · {nameOf(x.member_id)}{x.bill_id && <span className="tag">bill</span>}{x.annual_fee && <span className="tag">annual fee</span>}</div>
                      </div>
                      <div className="right"><strong>{euro(x.amount_cents)}</strong></div>
                    </div>
                  ))}
                </section>
              )
            })}
            {capped && <p className="muted small">Only the newest {CAP} expenses are searched (back to {oldest}). Older ones are not included.</p>}
          </>
        )
      )}
    </div>
  )
}
