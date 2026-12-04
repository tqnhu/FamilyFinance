import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { WITH_TAGS, withTags } from '../lib/expenseTags'
import { useAuth } from '../auth'
import { euro, monthStart, nextMonthStart } from '../lib/money'
import { categoryExpenses, monthKey, monthOffset, parseMonthKey, separateBillsIn, shiftMonth, spendByDay, sumCents } from '../lib/category'
import { isSeparateBill } from '../lib/expense'
import { isoDate } from '../lib/bills'
import type { Category, Expense, Member } from '../lib/types'
import AddExpense from './AddExpense'
import Bar from '../components/Bar'
import ExpenseList from '../components/ExpenseList'
import DayChart from '../components/DayChart'
import { useSubcategories } from '../lib/subcategories'

/** Every expense in one category for one month, opened from a category on Home. */
export default function CategoryDetail({ categoryId }: { categoryId: string }) {
  const { member } = useAuth()
  const [params, setParams] = useSearchParams()
  const isParent = member?.role === 'parent'
  const fromAddress = params.get('month')
  const key = monthOffset(fromAddress) !== null ? fromAddress! : monthKey(new Date())
  const viewed = parseMonthKey(key)!
  const prevStart = new Date(viewed.getFullYear(), viewed.getMonth() - 1, 1)

  const { subs } = useSubcategories()
  const sel = params.get('sub') ?? '' // '' = all of the category, a subcategory id, or 'none' (no subcategory)
  const [cats, setCats] = useState<Category[]>([])
  const [both, setBoth] = useState<Expense[]>([]) // this month and the one before, for the comparison
  const [people, setPeople] = useState<Member[]>([])
  const [editing, setEditing] = useState<Expense | null>(null)
  const [adding, setAdding] = useState(false)
  const [dayPick, setDayPick] = useState<{ key: string; day: number } | null>(null) // a day picked on the wide screen's chart: it belongs to the month it was picked in
  const day = dayPick?.key === key ? dayPick.day : null
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const [c, e, m] = await Promise.all([
      supabase.from('categories').select('*'),
      supabase.from('expenses').select(WITH_TAGS).gte('spent_on', monthStart(prevStart)).lt('spent_on', nextMonthStart(viewed))
        .order('spent_on', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('members').select('*'),
    ])
    if (c.error || e.error) setError((c.error ?? e.error)!.message)
    setCats((c.data ?? []) as Category[]); setBoth(withTags(e.data) as unknown as Expense[]); setPeople((m.data ?? []) as Member[]); setLoaded(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  useEffect(() => { void load() }, [load])

  const cat = cats.find(c => c.id === categoryId)
  const monthLabel = viewed.toLocaleDateString('en-IE', { month: 'long', year: 'numeric' })
  const back = (
    <div className="row">
      <Link to={`/?month=${key}`}>← Back to Home</Link>
      {isParent && <Link to="/review">Month review</Link>}
    </div>
  )
  if (error) return <>{back}<p className="error">Could not load this category: {error}</p></>
  if (!loaded) return <>{back}<p className="muted center-text">Loading…</p></>
  if (!cat) return <>{back}<section className="card"><h2>Category not found</h2><p className="muted">It may have been removed. Go back to Home to pick another.</p></section></>

  const startThis = monthStart(viewed), endThis = nextMonthStart(viewed)
  const thisMonth = both.filter(x => x.spent_on >= startThis && x.spent_on < endThis)
  const lastMonth = both.filter(x => x.spent_on < startThis)
  const everyday = categoryExpenses(thisMonth, categoryId)
  // the subcategory chips: this category's active ones, and any (archived too) that has spending this month
  const chips = subs.filter(x => x.category_id === categoryId && (!x.archived || everyday.some(e => e.subcategory_id === x.id)))
    .map(x => ({ id: x.id, name: x.archived ? `${x.name} (archived)` : x.name, budget: x.archived ? 0 : x.budget_cents, cents: sumCents(everyday.filter(e => e.subcategory_id === x.id)) }))
    .sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name))
  const noneCents = sumCents(everyday.filter(e => !e.subcategory_id))
  const hasChips = chips.length > 0
  const selValid = sel === 'none' || chips.some(c => c.id === sel) ? sel : '' // a subcategory that is gone, or from the address of another category, means all
  const inSel = <T extends { subcategory_id?: string | null }>(xs: T[]) => (selValid === '' ? xs : selValid === 'none' ? xs.filter(x => !x.subcategory_id) : xs.filter(x => x.subcategory_id === selValid))
  const selChip = chips.find(c => c.id === selValid)
  const mine = inSel(everyday)
  const total = sumCents(mine)
  const monthTotal = sumCents(thisMonth.filter(x => !isSeparateBill(x)))
  const before = sumCents(inSel(categoryExpenses(lastMonth, categoryId)))
  const yearlyBills = sumCents(inSel(separateBillsIn(thisMonth, categoryId)))
  const budget = selValid === '' ? cat.budget_cents : selChip?.budget ?? 0 // a subcategory has its own budget; "No subcategory" has none
  const groups = hasChips && selValid === '' ? { of: (x: Expense) => x.subcategory_id ?? '', label: (k: string) => (k ? chips.find(c => c.id === k)?.name ?? 'Subcategory' : 'No subcategory'), order: [...chips.map(c => c.id), ''] } : undefined
  const nameOf = (id: string) => people.find(p => p.user_id === id)?.display_name ?? '?'
  const canEdit = (x: Expense) => isParent || x.member_id === member?.user_id
  const go = (delta: number) => setParams({ category: categoryId, month: shiftMonth(key, delta), ...(sel ? { sub: sel } : {}) }, { replace: true })
  const pick = (v: string) => setParams({ category: categoryId, month: key, ...(v ? { sub: v } : {}) }, { replace: true })
  const isCurrent = monthOffset(key) === 0
  const diff = total - before

  const daysIn = new Date(viewed.getFullYear(), viewed.getMonth() + 1, 0).getDate()
  const perDay = spendByDay(mine, daysIn)
  const listed = inSel(thisMonth.filter(x => x.category_id === categoryId))
  const shown = day === null ? listed : listed.filter(x => Number(x.spent_on.slice(8, 10)) === day)
  const dayName = (d: number) => new Date(viewed.getFullYear(), viewed.getMonth(), d).toLocaleDateString('en-IE', { weekday: 'long', day: 'numeric', month: 'long' })
  const busiest = perDay.reduce((best, c, i) => (c > perDay[best] ? i : best), 0)
  const sums = (
    <section className="card cat-sum">
      <h2>{cat.emoji} {cat.name}{cat.archived ? ' (archived)' : ''}{selValid && <span className="muted" style={{ fontWeight: 400 }}> › {selValid === 'none' ? 'No subcategory' : selChip?.name}</span>}</h2>
      <div className="big">{euro(total)}</div>
      <p className="muted small">
        {mine.length} {mine.length === 1 ? 'expense' : 'expenses'}
        {monthTotal > 0 && total > 0 ? ` · ${Math.round((total / monthTotal) * 100)}% of ${isParent ? "the family's" : 'your'} spending this month` : ''}
      </p>
      {isParent && budget > 0 && <Bar spent={total} budget={budget} label={`of ${euro(budget)} ${selValid ? 'subcategory budget' : 'budget'}`} />}
      <p className="muted small">
        {before > 0
          ? `Last month: ${euro(before)} (${diff === 0 ? 'the same' : diff > 0 ? `${euro(diff)} more` : `${euro(-diff)} less`})`
          : total > 0 ? 'Nothing in this category last month.' : ''}
      </p>
      {yearlyBills > 0 && <p className="muted small">Not counted: {euro(yearlyBills)} of yearly bills and annual fees in this category. Bills are on the Plan page; annual fees are in the list below.</p>}
    </section>
  )

  return (
    <>
      <div className="cat-wide">
      {back}
      <div className="stepper">
        <button aria-label="Previous month" onClick={() => go(-1)} disabled={monthOffset(shiftMonth(key, -1)) === null /* too far back */}>‹</button>
        <strong>{monthLabel}</strong>
        <button aria-label="Next month" onClick={() => go(1)} disabled={isCurrent}>›</button>
      </div>

      <div className="cat-top">
        {sums}
        <section className="cat-days" aria-label="Spending by day">
          <div className="row"><strong>Spending by day</strong><span className="muted small">tap a day to list only that day</span></div>
          {total > 0 ? (
            <>
              <DayChart cents={perDay} month={viewed} picked={day} onPick={d => setDayPick(d === null ? null : { key, day: d })} />
              <p className="muted small" role="status">{day !== null ? <><strong>{dayName(day)}</strong>: {euro(perDay[day - 1])}</> : <>Busiest day: <strong>{dayName(busiest + 1)}</strong> ({euro(perDay[busiest])})</>}</p>
            </>
          ) : <p className="muted small">Nothing to show for this month yet.</p>}
        </section>
      </div>

      <div className="cat-body">
      {hasChips && (
        <div className="subfilter">
          <div className="muted small" id="subfilter-label">Subcategory</div>
          <div className="chips" role="radiogroup" aria-labelledby="subfilter-label">
            <button type="button" role="radio" aria-checked={selValid === ''} className={`chip ${selValid === '' ? 'on' : ''}`} onClick={() => pick('')}>All <span className="small">{euro(sumCents(everyday))}</span></button>
            {chips.map(c => <button type="button" role="radio" aria-checked={selValid === c.id} key={c.id} className={`chip ${selValid === c.id ? 'on' : ''}`} onClick={() => pick(c.id)}>{c.name} <span className="small">{euro(c.cents)}</span></button>)}
            {(noneCents > 0 || selValid === 'none') && <button type="button" role="radio" aria-checked={selValid === 'none'} className={`chip ${selValid === 'none' ? 'on' : ''}`} onClick={() => pick('none')}>No subcategory <span className="small">{euro(noneCents)}</span></button>}
          </div>
        </div>
      )}
      {hasChips && (
        <section className="card subrows" aria-label="Subcategory">
          <strong>Subcategory</strong>
          {([{ id: '', name: 'All', cents: sumCents(everyday), budget: cat.budget_cents }, ...chips, ...(noneCents > 0 || selValid === 'none' ? [{ id: 'none', name: 'No subcategory', cents: noneCents, budget: 0 }] : [])]).map(c => (
            <button key={c.id || 'all'} type="button" className={`subrow-pick ${selValid === c.id ? 'on' : ''}`} aria-pressed={selValid === c.id} onClick={() => pick(c.id)}>
              <span className="row"><strong>{c.name}</strong><span className="small muted">{c.budget > 0 ? `${euro(c.cents)} of ${euro(c.budget)}` : `${euro(c.cents)} · no budget`}</span></span>
              {isParent && c.budget > 0 && <Bar spent={c.cents} budget={c.budget} compact />}
            </button>
          ))}
        </section>
      )}

      <div className="cat-list">
        {day !== null && <p className="muted small" role="status">{shown.length} of {listed.length} {listed.length === 1 ? 'expense' : 'expenses'} shown, for {dayName(day)}. <button type="button" className="link" onClick={() => setDayPick(null)}>Show the whole month</button></p>}
        <ExpenseList expenses={shown} groups={groups} cats={cats} title="Expenses" nameOf={nameOf} canEdit={canEdit}
          onEdit={setEditing} onChanged={() => void load()} />
      </div>
      </div>
      </div>

      <button className="fab" aria-label={`Add expense to ${cat.name}`} onClick={() => setAdding(true)}><span aria-hidden="true">+</span>Add expense</button>
      {adding && <AddExpense cats={cats.filter(c => !c.archived)} defaultCategory={categoryId} defaultDate={key === monthKey(new Date()) ? undefined : isoDate(new Date(viewed.getFullYear(), viewed.getMonth() + 1, 0))} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); void load() }} />}
      {editing && (
        <AddExpense expense={editing} cats={cats.filter(c => !c.archived || c.id === editing.category_id)} nameOf={nameOf}
          onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void load() }} />
      )}
    </>
  )
}
