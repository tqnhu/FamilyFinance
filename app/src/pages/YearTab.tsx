import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { euroTidy, euroWhole } from '../lib/money'
import { MONTHS } from '../lib/bills'
import { yearModel, type SummaryRow } from '../lib/year'
import { yearBreakdown, type Detail } from '../lib/breakdown'
import { useChart } from '../lib/chartChoice'
import { useSubcategories } from '../lib/subcategories'
import { budgetHint } from '../lib/budget'
import { useGoals } from '../lib/goals'
import { useWide } from '../lib/useWide'
import type { Category } from '../lib/types'
import type { Tag } from '../lib/tags'
import { describeChoice, splitChoice } from '../lib/tagfilter'
import TagFilter from '../components/TagFilter'
import TaggedExpenses from '../components/TaggedExpenses'
import { CategoryBars, MonthlyChart } from '../components/charts'
import FlowChart from '../components/FlowChart'
import PieChart from '../components/PieChart'
import ShareBar from '../components/ShareBar'
import ChartToggle from '../components/ChartToggle'

/** Review → Year: a whole year by month and by category, and the family's goals. */
export default function YearTab({ year, tags, choice, setChoice }: { year: number; tags: Tag[]; choice: string[]; setChoice: (c: string[]) => void }) {
  const thisYear = new Date().getFullYear()
  const { subs } = useSubcategories()
  const [openCat, setOpenCat] = useState<string | null>(null)
  const [showE, setShowE] = useState(true) // the two tiles Everyday and Yearly bills decide what the charts count; the choice is not remembered
  const [showY, setShowY] = useState(false)
  const [items, setItems] = useState<Map<string, { name: string; cents: number; kind: string }[]>>(new Map()) // the names of the bills and annual fees, by category
  const [rowsIn, setRowsIn] = useState<{ rows: SummaryRow[]; all: Category[] } | null>(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)
  const [cats, setCats] = useState<Category[]>([])
  const [allTime, setAllTime] = useState<{ total: number; n: number } | null>(null)
  const [chart, setChart] = useChart()
  const { goals, contribs } = useGoals()
  const wide = useWide()
  const wide2 = useWide(900)

  const filtered = choice.length > 0
  const choiceKey = choice.join(',')

  useEffect(() => {
    let alive = true
    setBusy(true)
    const { ids, untagged } = splitChoice(choice)
    // with a tag chosen the database adds up only those expenses; the budgets are left out (a budget covers all spending)
    const summary = filtered ? supabase.rpc('year_summary_by_tag', { y: year, tag_ids: ids, include_untagged: untagged }) : supabase.rpc('year_summary', { y: year })
    Promise.all([summary, supabase.from('categories').select('*')]).then(([s, c]) => {
      if (!alive) return
      if (s.error || c.error) setError((s.error ?? c.error)!.message)
      else {
        setError('')
        const rows = (s.data ?? []) as SummaryRow[], all = (c.data ?? []) as Category[]
        setCats(all)
        setRowsIn({ rows, all: filtered ? all.map(x => ({ ...x, budget_cents: 0 })) : all })
      }
      setBusy(false)
    })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [year, choiceKey, version])

  useEffect(() => { // what carries the chosen tags over all time
    if (!filtered) return setAllTime(null)
    let alive = true
    const { ids, untagged } = splitChoice(choice)
    void supabase.rpc('tags_total', { tag_ids: ids, include_untagged: untagged }).then(r => { const x = (r.data as { total_cents: number; n: number }[] | null)?.[0]; if (alive && !r.error && x) setAllTime({ total: Number(x.total_cents), n: Number(x.n) }) })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choiceKey, version])

  useEffect(() => { // the names of the yearly bills and annual fees paid in the year (not available while a tag is chosen)
    if (filtered) return setItems(new Map())
    let alive = true
    void supabase.from('expenses').select('category_id, note, amount_cents, bill_id, monthly_fee, annual_fee').gte('spent_on', `${year}-01-01`).lt('spent_on', `${year + 1}-01-01`).or('annual_fee.eq.true,bill_id.not.is.null').limit(1000).then(r => {
      if (!alive || r.error) return
      const m = new Map<string, Map<string, { name: string; cents: number; kind: string }>>()
      for (const x of (r.data ?? []) as { category_id: string | null; note: string; amount_cents: number; bill_id: string | null; monthly_fee: boolean; annual_fee: boolean }[]) {
        if (!((x.bill_id && !x.monthly_fee) || x.annual_fee)) continue // a monthly fee is everyday spending
        const k = x.category_id ?? 'none', n = (x.note || 'Unnamed').trim(), id = n.toLowerCase()
        const g = m.get(k) ?? new Map(); const cur = g.get(id) ?? { name: n, cents: 0, kind: x.bill_id ? 'bill' : 'annual fee' }
        cur.cents += x.amount_cents; g.set(id, cur); m.set(k, g)
      }
      setItems(new Map([...m].map(([k, g]) => [k, [...g.values()].sort((a, b) => b.cents - a.cents)])))
    })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [year, filtered, version])

  const data = useMemo(() => {
    if (!rowsIn) return null
    const kept = rowsIn.rows.filter(r => (r.is_bill ? showY : showE)) // everyday rows and yearly rows, as the two tiles say
    const used = showE ? rowsIn.all : rowsIn.all.map(x => ({ ...x, budget_cents: 0 })) // budgets cover everyday spending: left out while it is off
    const usedSubs = filtered || !showE ? subs.map(x => ({ ...x, budget_cents: 0 })) : subs
    return { model: yearModel(kept, used, true), split: yearBreakdown(kept, used, true, usedSubs), all: yearModel(rowsIn.rows, rowsIn.all, true), kept }
  }, [rowsIn, showE, showY, subs, filtered])
  const monthsCounted = year === thisYear ? new Date().getMonth() + 1 : 12
  const active = goals.filter(g => g.status === 'active')
  const shown = chart === 'flow' && !wide ? 'pie' : chart // the flow diagram needs a wide screen
  const spendingWord = showE && showY ? 'spending' : showY ? 'yearly bills and annual fees' : 'everyday spending'
  const toggleE = () => { if (showY) setShowE(!showE) } // one tile always stays on
  const toggleY = () => { if (showE) setShowY(!showY) }
  const about = filtered ? ` tagged ${describeChoice(choice, tags)}` : ''
  const mixTotals = useMemo(() => data?.split.mix.map(m => m.cents.reduce((a, b) => a + b, 0)) ?? [], [data])

  if (error) return <p className="error">Could not load the year: {error}. Has the latest SQL migration been run?</p>
  if (!data) return <p className="muted center-text">Loading…</p>
  const { model, split, all, kept } = data
  const both = showE && showY
  // the two tiles on the right follow the pick
  const per = showY && !showE ? { label: 'A month to put aside', value: Math.round(model.bills / 12) } : { label: both ? 'A month, all together' : 'Everyday per month', value: Math.round(model.total / monthsCounted) }
  const kindsOf = (keys: string[]) => ({ day: kept.filter(r => !r.is_bill && keys.includes(r.category_id ?? 'none')).reduce((a, r) => a + r.total_cents, 0), yearly: kept.filter(r => r.is_bill && keys.includes(r.category_id ?? 'none')).reduce((a, r) => a + r.total_cents, 0) })
  // what a category row opens into: its subcategories, or (with yearly bills on) its everyday spending and the bills and fees in it
  const panelOf = (s: (typeof split.slices)[number]): { title: string; details: (Detail & { kind?: string })[] } | null => {
    if (s.bySub) return { title: s.detailTitle, details: s.details }
    if (!showY || s.group) return null
    const k = kindsOf(s.keys); const list: { name: string; cents: number; kind?: string }[] = []
    if (showE && k.day > 0) list.push({ name: 'Everyday spending', cents: k.day })
    const named = s.keys.flatMap(key => items.get(key) ?? [])
    if (named.length && named.reduce((a, x) => a + x.cents, 0) === k.yearly) list.push(...named); else if (k.yearly > 0) list.push({ name: 'Yearly bills and annual fees', cents: k.yearly })
    if (!list.length || (list.length === 1 && list[0].name === 'Everyday spending')) return null
    const pcts = list.map(x => Math.round((x.cents / s.cents) * 1000) / 10)
    return { title: `What ${s.name} is made of`, details: list.map((x, i) => ({ name: x.name, kind: x.kind, cents: x.cents, pct: pcts[i], width: Math.round((x.cents / s.cents) * 100) })) }
  }
  // a click on a chart opens the same details as a click on that category's row (when it has any), and brings the row into view on a phone
  const pickCategory = (id: string) => {
    const s = split.slices.find(x => x.id === id)
    if (!s || !panelOf(s)) return
    setOpenCat(openCat === id ? null : id)
    if (!wide2) requestAnimationFrame(() => document.getElementById(`bd-${id}`)?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }))
  }
  const chosenId = openCat ?? undefined
  const shares = split.slices.map(s => `${s.name} ${s.pct.toFixed(1)}%`).join(', ')

  return (
    <div style={{ opacity: busy ? 0.6 : 1, transition: 'opacity .15s' }}>
      <TagFilter tags={tags} choice={choice} onChange={setChoice} />
      <section className="card rv-hero-row">
        <div><p className="muted">Spent in {year}{about}</p>
        <div className="hero">{euroWhole(all.total)}</div></div>
        <div className="tiles">
          <button type="button" className="tile pick" aria-pressed={showE} onClick={toggleE}><span className="muted small">Everyday{showE ? ' ✓' : ''}</span><b>{euroWhole(all.everyday)}</b></button>
          <button type="button" className="tile pick" aria-pressed={showY} onClick={toggleY}><span className="muted small">{filtered ? 'Yearly bills and annual fees with these tags' : 'Yearly bills'}{showY ? ' ✓' : ''}</span><b>{euroWhole(all.bills)}</b></button>
          <div className="tile"><span className="muted small">{per.label}</span><b>{euroWhole(per.value)}</b></div>
          <div className="tile"><span className="muted small">{showY && !showE ? 'Heaviest month' : 'Busiest month'}</span><b>{model.topMonth ? `${MONTHS[model.topMonth.month - 1]} · ${euroWhole(model.topMonth.total)}` : '–'}</b></div>
        </div>
      </section>
      <p className="muted small">Monthly fees (like a subscription) are counted as Everyday, in the month they were charged. Yearly, half-yearly and quarterly bills and annual fees are {showY ? 'counted below, with the Yearly bills tile on' : 'kept apart: tap Yearly bills to see them'}.{filtered ? ' While a tag is chosen, budgets, How the mix changed and Goals are hidden.' : ''}</p>

      {filtered && allTime && <p className="bd-alltime">All time: <b>{euroTidy(allTime.total)}</b> in {allTime.n} {allTime.n === 1 ? 'expense' : 'expenses'}, yearly bills included</p>}
      <section className="card">
        <h2>Where the money went</h2>
        {split.total === 0 ? <p className="muted">{filtered ? `No ${spendingWord}${about} recorded in ${year}.` : `No ${spendingWord} recorded in ${year} yet.`}</p> : (
          <>
            <ChartToggle value={shown} onChange={setChart} flow={wide} />
            <div className={`rv-where ${shown}`}>
            {shown === 'pie'
              ? <PieChart slices={split.slices} label={`Pie chart of ${spendingWord} in ${year}: ${shares}`} onPick={pickCategory} activeId={chosenId} />
              : shown === 'flow' ? <FlowChart slices={split.slices} total={split.total} title={`${spendingWord} in ${year}`} onPick={pickCategory} activeId={chosenId} />
              : <div className="rv-bars"><ShareBar slices={split.slices} label={`Share of the year's spending: ${shares}`} onPick={pickCategory} activeId={chosenId} /><CategoryBars categories={model.categories} /></div>}
            <div className="rv-list">
            {split.slices.map(s => {
              const panel = panelOf(s)
              const isOpen = Boolean(panel) && openCat === s.id
              const yearlyHere = both ? kindsOf(s.keys).yearly : 0
              const main = (
                <>
                  <span className="bd-dot" style={{ background: s.color }} aria-hidden="true" />
                  <span className="bd-main"><span className="bd-name">{s.emoji && `${s.emoji} `}{s.name}</span><span className="muted small">{euroTidy(Math.round(s.cents / monthsCounted))} a month{yearlyHere > 0 ? ` · includes ${euroTidy(yearlyHere)} of yearly bills` : ''}</span></span>
                  <span className="bd-nums"><b>{euroTidy(s.cents)}</b><span className="muted small">{s.pct.toFixed(1)}%</span></span>
                  {panel && <span className="bd-chev" aria-hidden="true" style={{ transform: isOpen ? 'rotate(180deg)' : undefined }}>⌄</span>}
                </>
              )
              return (
                <div key={s.id} id={`bd-${s.id}`} className="bd-item">
                  {panel
                    ? <button className="bd-row" aria-expanded={isOpen} onClick={() => setOpenCat(isOpen ? null : s.id)}>{main}</button>
                    : <div className="bd-row static">{main}</div>}
                  {isOpen && panel && (
                    <div className="bd-panel" data-testid={`panel-${s.id}`}>
                      <div className="bd-panel-title">{panel.title}</div>
                      {panel.details.map(d => {
                        const dh = d.budget ? budgetHint(d.cents, d.budget, year < thisYear) : null // the yearly budget: twelve times the monthly one
                        return (
                          <div key={d.name} className="bd-detail">
                            <span>{d.name}{d.kind ? <span className="muted small"> {d.kind}</span> : null}</span><b>{euroTidy(d.cents)}</b><span className="muted bd-share">{d.pct.toFixed(1)}%</span>
                            <div className="bd-mini"><div className={dh?.state} style={dh ? { width: `${dh.pct}%` } : { width: `${d.width}%`, background: s.color }} /></div>
                            {dh && <span className={`bd-budget-text small ${dh.state}`} style={{ gridColumn: '1 / -1' }}>{dh.text}</span>}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
            </div>
            </div>
            {!showY && all.bills > 0 ? <p className="muted small bd-apart">Yearly bills and annual fees{about} ({euroTidy(all.bills)}) are kept apart: tap the Yearly bills tile to see them. <Link to="/plan">See in Plan</Link></p> : filtered && !showY && <p className="muted small bd-apart">No yearly bills or annual fees{about} in {year}.</p>}
          </>
        )}
      </section>

      <section className="card"><h2>Spending by month</h2><MonthlyChart model={model} year={year} wide={wide2} /></section>

      {filtered && <TaggedExpenses from={`${year}-01-01`} to={`${year + 1}-01-01`} choice={choice} title={`Expenses${about}`} cats={cats} version={version} onChanged={() => setVersion(v => v + 1)} />}
      <div className="rv-pair">
      {!filtered && showE && split.total > 0 && (
        <section className="card">
          <h2>How the mix changed</h2>
          <p className="muted small">Each column is one month, split by each category's share of that month's spending.</p>
          <div className="bd-mix" role="img" aria-label="Monthly share of spending by category">
            {split.mix.map((m, mi) => {
              const tot = mixTotals[mi]
              return (
                <div key={m.month} className="bd-col" style={{ opacity: tot === 0 ? 0.15 : 1 }} title={tot === 0 ? undefined : `${MONTHS[m.month - 1]}: ${split.slices.map((s, i) => `${s.name} ${Math.round((m.cents[i] / tot) * 100)}%`).join(', ')}`}>
                  {tot === 0 ? <div style={{ flex: 1, background: '#9aa8a3' }} /> : [...split.slices.keys()].reverse().filter(i => m.cents[i] > 0).map(i => <div key={i} style={{ flex: `${m.cents[i]} 1 0%`, background: split.slices[i].color }} />)}
                </div>
              )
            })}
          </div>
          <div className="bd-months" aria-hidden="true">{MONTHS.map((n, i) => <span key={i}>{n[0]}</span>)}</div>
        </section>
      )}

      {!filtered && active.length > 0 && (
        <section className="card">
          <h2>Goals</h2>
          <p className="muted small">Progress today, whichever year is open.</p>
          {active.map(g => {
            const raised = contribs.filter(c => c.goal_id === g.id).reduce((s, c) => s + c.amount_cents, 0)
            const pct = Math.round((raised / g.target_cents) * 100)
            return (
              <div key={g.id}>
                <div className="goal-line"><span>{g.emoji} {g.name}</span><span><b>{euroTidy(raised)}</b> of {euroTidy(g.target_cents)} ({pct}%)</span></div>
                <div className="bar" role="img" aria-label={`${g.name}: ${pct}% of the goal`}><div className="fill ok" style={{ width: `${Math.min(100, pct)}%` }} /></div>
              </div>
            )
          })}
          <Link className="bd-link" to="/goals">Open Goals ›</Link>
        </section>
      )}
      </div>
    </div>
  )
}
