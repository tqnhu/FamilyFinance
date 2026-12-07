import { Fragment, useEffect, useMemo, useState } from 'react'
import NoteCard from '../components/NoteCard'
import { whatChanged } from '../lib/learning'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { WITH_TAGS, withTags } from '../lib/expenseTags'
import { euro, euroTidy } from '../lib/money'
import { parseMonthKey, spendByDay } from '../lib/category'
import { isSeparateBill } from '../lib/expense'
import { breakdown, monthWindows, splitForComparison, type Breakdown as B } from '../lib/breakdown'
import { budgetHint } from '../lib/budget'
import { useChart } from '../lib/chartChoice'
import { useSubcategories } from '../lib/subcategories'
import { useWide } from '../lib/useWide'
import type { Category, Expense } from '../lib/types'
import type { Tag } from '../lib/tags'
import { filterBySearch } from '../lib/search'
import SearchToggle from '../components/SearchToggle'
import { describeChoice, filterByTags, splitChoice } from '../lib/tagfilter'
import TagFilter from '../components/TagFilter'
import TaggedExpenses from '../components/TaggedExpenses'
import FlowChart from '../components/FlowChart'
import PieChart from '../components/PieChart'
import ShareBar from '../components/ShareBar'
import ChartToggle from '../components/ChartToggle'
import SliceBars from '../components/SliceBars'
import DayChart from '../components/DayChart'

type Row = Pick<Expense, 'note' | 'category_id' | 'subcategory_id' | 'tag_ids' | 'amount_cents' | 'bill_id' | 'monthly_fee' | 'annual_fee' | 'spent_on'>

const monthName = (d: Date, style: 'long' | 'short' = 'long') => d.toLocaleDateString('en-IE', { month: style })
const deltaText = (d: number, vs: string) => `${d > 0 ? '▲' : d < 0 ? '▼' : '='} ${d === 0 ? 'same' : euroTidy(Math.abs(d))} vs ${vs}`

/** Review → Month: where one month's money went, compared with the month before. Opens on the current month. */
export default function MonthTab({ monthKey: key, tags, choice, setChoice }: { monthKey: string; tags: Tag[]; choice: string[]; setChoice: (c: string[]) => void }) {
  const [compare, setCompare] = useState(true)
  const [query, setQuery] = useState('') // the search box (notes and amounts); kept when the month changes
  const [open, setOpen] = useState<string | null | undefined>(undefined) // undefined = the first row, until the user chooses
  const [chart, setChart] = useChart()
  const [rows, setRows] = useState<Row[] | null>(null)
  const [cats, setCats] = useState<Category[]>([])
  const [tagList, setTagList] = useState<{ id: string; name: string }[]>([])
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0) // bumped after an expense is corrected, to read again
  const [dayPick, setDayPick] = useState<{ key: string; day: number } | null>(null) // a day picked in the chart of the month (kept per month)
  const [allTime, setAllTime] = useState<{ total: number; n: number } | null>(null)
  const wide = useWide()
  const { subs } = useSubcategories()
  const wide2 = useWide(900) // two columns, and the flow diagram with its tags level

  const viewed = parseMonthKey(key)!
  const w = monthWindows(key)
  useEffect(() => setOpen(undefined), [key])
  const shown = chart === 'flow' && !wide ? 'pie' : chart // the flow diagram needs a wide screen
  const flowing = shown === 'flow' && wide2 // on a wide screen the list picks which category's tags the diagram opens up

  useEffect(() => {
    let alive = true
    setRows(null)
    Promise.all([
      supabase.from('expenses').select(WITH_TAGS).gte('spent_on', w.prevStart).lt('spent_on', w.end),
      supabase.from('categories').select('*'),
      supabase.from('tags').select('id, name'),
    ]).then(([e, c, t]) => {
      if (!alive) return
      if (e.error || c.error) { setError((e.error ?? c.error)!.message); return }
      setError(''); setRows(withTags(e.data) as unknown as Row[]); setCats((c.data ?? []) as Category[]); setTagList((t.data ?? []) as { id: string; name: string }[])
    })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, version])

  const searching = query.trim() !== ''
  const filtered = choice.length > 0 || searching
  const choiceKey = choice.join(',')
  useEffect(() => { // what carries the chosen tags over all time, so a trip that spans months has its grand total
    if (choice.length === 0 || searching) return setAllTime(null)
    let alive = true
    const { ids, untagged } = splitChoice(choice)
    void supabase.rpc('tags_total', { tag_ids: ids, include_untagged: untagged }).then(r => { const x = (r.data as { total_cents: number; n: number }[] | null)?.[0]; if (alive && !r.error && x) setAllTime({ total: Number(x.total_cents), n: Number(x.n) }) })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choiceKey, version, searching])

  const model: B | null = useMemo(() => {
    if (!rows) return null
    const { cur, prev } = splitForComparison(rows, key)
    // while a tag is chosen the budgets are left out: a budget covers all spending, not one tag
    const pick = (r: Row[]) => filterBySearch(filterByTags(r, choice), query)
    return breakdown(pick(cur), compare ? pick(prev) : null, filtered ? cats.map(c => ({ ...c, budget_cents: 0 })) : cats, tagList, filtered ? subs.map(x => ({ ...x, budget_cents: 0 })) : subs)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, cats, tagList, subs, key, compare, choiceKey, query])

  const prevDate = new Date(viewed.getFullYear(), viewed.getMonth() - 1, 1)
  const prevName = monthName(prevDate, 'short'), prevLong = monthName(prevDate)
  const monthLabel = viewed.toLocaleDateString('en-IE', { month: 'long', year: 'numeric' })
  const about = (choice.length > 0 ? ` tagged ${describeChoice(choice, tags)}` : '') + (searching ? ` matching “${query.trim()}”` : '')
  const caption = w.current ? `Everyday spending${about}, 1 to ${w.lastDay} ${monthName(viewed)}` : `Everyday spending${about} in ${monthName(viewed)}`
  const pickedId = model ? (model.slices.find(s => s.id === open)?.id ?? model.slices[0]?.id) : undefined
  const pickedSlice = model?.slices.find(s => s.id === pickedId)
  const chosenId = typeof open === 'string' ? open : undefined // the category the user picked: the charts light it up and dim the rest
  const pickCategory = (id: string) => { // a click on a chart does what a click on that category's row does
    setOpen(flowing ? id : chosenId === id ? null : id)
    if (!wide2) requestAnimationFrame(() => document.getElementById(`bd-${id}`)?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }))
  }
  const budgetOfSlice = (s: { categoryId: string | null }) => (filtered || !s.categoryId ? 0 : cats.find(c => c.id === s.categoryId)?.budget_cents ?? 0)
  // the days of the month, for the chart under the pie: everyday spending only, like the figure at the top
  const daysIn = new Date(viewed.getFullYear(), viewed.getMonth() + 1, 0).getDate()
  const monthRows = useMemo(() => (rows ? filterBySearch(filterByTags(splitForComparison(rows, key).cur, choice), query).filter(x => !isSeparateBill(x)) : []), [rows, key, choiceKey, query])
  const perDay = spendByDay(monthRows, daysIn)
  const dayNow = dayPick?.key === key && perDay[dayPick.day - 1] > 0 ? dayPick.day : null
  const dayDate = (d: number) => new Date(viewed.getFullYear(), viewed.getMonth(), d).toLocaleDateString('en-IE', { weekday: 'short', day: 'numeric', month: 'short' })
  const busiest = perDay.reduce((best, c, i) => (c > perDay[best] ? i : best), 0)
  const dayItems = dayNow ? (monthRows as unknown as Expense[]).filter(x => Number(x.spent_on.slice(8, 10)) === dayNow) : []
  const parts = rows && compare && !filtered && !searching ? splitForComparison(rows, key) : null
  const changed = parts ? whatChanged(parts.cur, parts.prev, cats, prevLong, w.current) : null
  const shares = (m: B) => m.slices.map(s => `${s.name} ${s.pct.toFixed(1)}%`).join(', ')

  const tagRow = (
    <div className="tagrow">
      <TagFilter tags={tags} choice={choice} onChange={setChoice} />
      <SearchToggle onQuery={setQuery} />
    </div>
  )
  const Right = wide2 ? 'div' : Fragment

  return (
    <>
      {!wide2 && tagRow}
      {searching && <p className="searchinfo" role="status"><span>Filter on · {monthRows.length} {monthRows.length === 1 ? 'expense' : 'expenses'}. Budgets are hidden while a filter is on.</span><Link className="link small" to={`/search?q=${encodeURIComponent(query.trim())}`}>All months ›</Link></p>}
      <div className="bd-controls end">
        <label className="bd-compare">
          <span>Compare with {prevLong}</span>
          <input type="checkbox" role="switch" checked={compare} onChange={e => setCompare(e.target.checked)} />
        </label>
      </div>

      {error ? <p className="error">Could not load the month: {error}</p> : !model ? <p className="muted center-text">Loading…</p> : model.total === 0 ? (
        <section className="card"><h2>Nothing to show yet</h2><p className="muted">{filtered ? `No everyday spending${about} is recorded for ${monthLabel}.` : `No everyday spending is recorded for ${monthLabel}. Add an expense on Home and it will appear here.`}</p></section>
      ) : (
        <>
        {changed && <NoteCard title="What changed" text={changed} />}
        <div className={`rv-grid ${shown}`}>
          <div className="card rv-main">
            <div className="rv-hero">
            <p className="muted small">{caption}</p>
            <div className="big">{euroTidy(model.total)}</div>
            {compare && model.delta !== null && model.prevTotal! > 0 && (
              <p className={`bd-delta ${model.delta > 0 ? 'up' : 'down'}`}>
                {model.delta === 0 ? `The same as ${prevLong}` : `${model.delta > 0 ? '▲' : '▼'} ${euroTidy(Math.abs(model.delta))} ${model.delta > 0 ? 'more' : 'less'} than ${prevLong}${w.current ? ' so far' : ''}`}
              </p>
            )}
            {filtered && allTime && <p className="bd-alltime">All time: <b>{euroTidy(allTime.total)}</b> in {allTime.n} {allTime.n === 1 ? 'expense' : 'expenses'}, yearly bills included</p>}
            </div>
            <div className="rv-chart">
            <div className="rv-chart-head"><h2 className="wide-only">Where the money went</h2><ChartToggle value={shown} onChange={setChart} flow={wide} /></div>
            {shown === 'pie' && <PieChart slices={model.slices} label={`Pie chart of ${caption.toLowerCase()}: ${shares(model)}`} onPick={pickCategory} activeId={chosenId} />}
            {shown === 'bars' && (
              <>
                <ShareBar slices={model.slices} label={`Share of spending: ${shares(model)}`} onPick={pickCategory} activeId={chosenId} />
                <SliceBars slices={model.slices} budgetOf={budgetOfSlice} onPick={pickCategory} activeId={chosenId} />
              </>
            )}
            {shown === 'flow' && <FlowChart slices={model.slices} total={model.total} title={caption} pickedId={flowing ? pickedId : undefined} onPick={pickCategory} activeId={flowing ? undefined : chosenId} />}
            {model.separateBills > 0 ? (
              <p className="muted small bd-apart">Yearly bills and annual fees{about} {w.current ? 'this month' : 'that month'} ({euroTidy(model.separateBills)}) are kept apart. <Link to="/plan">See in Plan</Link></p>
            ) : filtered && <p className="muted small bd-apart">No yearly bills or annual fees{about} {w.current ? 'this month' : 'that month'}.</p>}
            </div>
          </div>

          <Right {...(wide2 ? { className: 'rv-right' } : {})}>
          {wide2 && <section className="card rv-tags"><h2>Tags</h2>{tagRow}</section>}
          {wide2 && (
            <section className="card rv-expenses" aria-label="Latest expenses">
              <div className="row"><h2>Expenses</h2><span className="muted small">{monthRows.length} {w.current ? 'this month' : 'that month'}</span></div>
              {(monthRows as unknown as Expense[]).slice(0, 5).map(x => {
                const c = cats.find(k => k.id === x.category_id)
                return (
                  <div key={x.id} className="row item">
                    <div className="grow">{x.note || c?.name || 'Expense'}<div className="muted small">{c?.name ?? 'No category'} · {dayDate(Number(x.spent_on.slice(8, 10)))}</div></div>
                    <strong>{euro(x.amount_cents)}</strong>
                  </div>
                )
              })}
              <Link className="link small" to="/search">Search all months ›</Link>
            </section>
          )}
          <section className="card rv-side">
            <div className="row"><h2>By category</h2><span className="muted small">Share of {euroTidy(model.total)}</span></div>
            {model.slices.map(s => {
              const isOpen = !flowing && (open === undefined ? model.slices[0]?.id : open) === s.id
              const budget = s.categoryId ? cats.find(c => c.id === s.categoryId)?.budget_cents ?? 0 : 0
              const hint = budgetHint(s.cents, budget, !w.current)
              return (
                <div key={s.id} id={`bd-${s.id}`} className="bd-item">
                  <button className={`bd-row ${flowing && pickedId === s.id ? 'picked' : ''}`} {...(flowing ? { 'aria-pressed': pickedId === s.id } : { 'aria-expanded': isOpen })} onClick={() => setOpen(flowing ? s.id : isOpen ? null : s.id)}>
                    <span className="bd-dot" style={{ background: s.color }} aria-hidden="true" />
                    <span className="bd-main">
                      <span className="bd-name">{s.emoji && `${s.emoji} `}{s.name}</span>
                      {compare && s.delta !== null && model.prevTotal! > 0 && <span className={`bd-delta small ${s.delta > 0 ? 'up' : 'down'}`}>{deltaText(s.delta, prevName)}</span>}
                      {hint && (
                        <span className="bd-budget" data-state={hint.state}>
                          <span className="bd-budget-bar" aria-hidden="true"><i className={hint.state} style={{ width: `${hint.pct}%` }} /></span>
                          <span className={`bd-budget-text small ${hint.state}`}>{hint.text}</span>
                        </span>
                      )}
                    </span>
                    <span className="bd-nums"><b>{euroTidy(s.cents)}</b><span className="muted small">{s.pct.toFixed(1)}%</span></span>
                    {!flowing && <span className="bd-chev" aria-hidden="true" style={{ transform: isOpen ? 'rotate(180deg)' : undefined }}>⌄</span>}
                  </button>
                  {isOpen && (
                    <div className="bd-panel" data-testid={`panel-${s.id}`}>
                      <div className="bd-panel-title">{s.detailTitle}</div>
                      {s.details.map(d => {
                        const dh = d.sub && d.budget ? budgetHint(d.cents, d.budget, !w.current) : null // a subcategory with a budget shows how much of it is used
                        return (
                        <div key={d.name} className="bd-detail">
                          <span>{d.name}</span><b>{euroTidy(d.cents)}</b><span className="muted bd-share">{s.group || s.bySub ? `${d.pct.toFixed(1)}%` : `${Math.round(d.pct)}%`}</span>
                          <div className="bd-mini"><div className={dh?.state} style={dh ? { width: `${dh.pct}%` } : { width: `${d.width}%`, background: s.color }} /></div>
                          {dh && <span className={`bd-budget-text small ${dh.state}`} style={{ gridColumn: '1 / -1' }}>{dh.text}</span>}
                        </div>
                      )})}
                      {s.categoryId && <Link className="bd-link" to={`/review?category=${s.categoryId}&month=${key}`}>See all expenses in {s.name} ›</Link>}
                    </div>
                  )}
                </div>
              )
            })}
            {flowing && pickedSlice?.categoryId && <Link className="bd-link" to={`/review?category=${pickedSlice.categoryId}&month=${key}`}>See all expenses in {pickedSlice.name} ›</Link>}
          </section>
          </Right>
          <section className="card rv-day">
            <div className="row"><h2>Spending by day</h2><span className="muted small">{perDay[busiest] > 0 ? `Busiest day: ${dayDate(busiest + 1)}, ${euro(perDay[busiest])}` : ''}</span></div>
            <DayChart cents={perDay} month={viewed} picked={dayNow} onPick={d => setDayPick(d ? { key, day: d } : null)} />
            {dayNow && (
              <>
                <p className="muted small"><strong>{dayDate(dayNow)}: {euro(perDay[dayNow - 1])}</strong> · {dayItems.length} {dayItems.length === 1 ? 'expense' : 'expenses'}. Tap the day again to clear it.</p>
                {dayItems.map(x => (
                  <div key={x.id} className="row item">
                    <div className="grow">{x.note || cats.find(c => c.id === x.category_id)?.name || 'No category'}<div className="muted small">{cats.find(c => c.id === x.category_id)?.name ?? 'No category'}</div></div>
                    <div className="right"><strong>{euro(x.amount_cents)}</strong></div>
                  </div>
                ))}
              </>
            )}
          </section>
        </div>
          {choice.length > 0 && <TaggedExpenses from={w.start} to={w.end} choice={choice} title={`Expenses${about}`} cats={cats} version={version} onChanged={() => setVersion(v => v + 1)} />}
          <p className="muted small">{filtered ? 'Budgets cover all spending, so their hints are hidden while a tag is chosen. ' : ''}{compare ? `The comparison uses ${w.current ? `the same days of ${prevLong}` : `all of ${prevLong}`}. ` : ''}Monthly fees count as everyday spending in the month charged.{filtered ? '' : " Budgets are today's budgets."}</p>
        </>
      )}
    </>
  )
}
