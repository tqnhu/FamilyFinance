import LoadError from '../components/LoadError'
import { useEffect, useState, type FormEvent } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth'
import { euro, euroWhole, parseEuro, today } from '../lib/money'
import { FREQ, MONTHS, UPCOMING_DAYS, URGENCY_ICON, comingUp, dueList, dueText, isMonthlyBill, monthlySetAside, nextUnpaid, urgency, useBills, yearlyCost, type Bill, type Due } from '../lib/bills'
import type { Category } from '../lib/types'
import Sheet from '../components/Sheet'
import ImportTab from './ImportTab'
import TagPicker from '../components/TagPicker'
import { useTags } from '../lib/tags'
import SubcategoryPicker from '../components/SubcategoryPicker'
import { budgetProblem, plannedCents, roomCents, useSubcategories, type Subcategory } from '../lib/subcategories'
import { useWide } from '../lib/media'
import PlanYear from '../components/PlanYear'
import { useConfirm } from '../components/Confirm'

type Tab = 'budgets' | 'bills' | 'import' | 'year'
type BillsData = ReturnType<typeof useBills>

export default function Plan() {
  const [params, setParams] = useSearchParams()
  if (params.get('tab') === 'rules') return <Navigate to="/settings?tab=config" replace /> // the rules moved to Settings → Configuration
  if (params.get('tab') === 'family') return <Navigate to="/settings?tab=family" replace /> // invite codes moved to Settings
  return <><h1 className="sr-only">Plan</h1><PlanBody tab={(params.get('tab') as Tab) || 'budgets'} setTab={t => setParams(t === 'budgets' ? {} : { tab: t })} /></>
}

/** The Plan screen once the old addresses have been redirected. On a wide screen Budgets and Bills sit side by side under one summary, and a Year tab suggests next year's plan. */
function PlanBody({ tab, setTab }: { tab: Tab; setTab: (t: Tab) => void }) {
  const wide = useWide()
  const data = useBills() // shared by the summary, the budgets and the bills, so a change in one updates the others
  const [monthly, setMonthly] = useState(0)
  if (wide) {
    const shown = tab === 'import' || tab === 'year' ? tab : 'plan'
    return (
      <div className="plan-wide">
        <div className="plan-head">
          <div aria-hidden="true"><div className="page-title">Plan</div><div className="muted small">Budgets, bills and the year ahead</div></div>
          <div className="seg" role="tablist">
            {([['plan', 'Budgets and bills'], ['year', 'Year'], ['import', 'Import']] as const).map(([id, label]) => (
              <button key={id} role="tab" aria-selected={shown === id} className={shown === id ? 'on' : ''} onClick={() => setTab(id === 'plan' ? 'budgets' : id)}>{label}</button>
            ))}
          </div>
        </div>
        {shown === 'plan' && (
          <>
            <PlanBanner bills={data.bills} monthly={monthly} />
            <div className="plan-cols">
              <div className="plan-col"><BudgetsTab bills={data.bills} bare onMonthly={setMonthly} /></div>
              <div className="plan-col"><BillsTab data={data} /></div>
            </div>
          </>
        )}
        {shown === 'year' && <PlanYear bills={data.bills} payments={data.payments} reload={data.reload} />}
        {shown === 'import' && <ImportTab />}
      </div>
    )
  }
  const narrow: Tab = tab
  return (
    <>
      <div className="seg" role="tablist">
        {([['budgets', 'Budgets'], ['bills', 'Bills'], ['year', 'Year'], ['import', 'Import']] as const).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={narrow === id} className={narrow === id ? 'on' : ''} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      {narrow === 'budgets' && <BudgetsTab bills={data.bills} />}
      {narrow === 'bills' && <BillsTab data={data} />}
      {narrow === 'year' && <PlanYear bills={data.bills} payments={data.payments} reload={data.reload} />}
      {narrow === 'import' && <ImportTab />}
    </>
  )
}

/** One line for the whole plan: what the everyday budgets and the bills put aside add up to, a month and a year. */
function PlanBanner({ bills, monthly }: { bills: Bill[]; monthly: number }) {
  const setAside = bills.filter(b => !b.archived && !isMonthlyBill(b)).reduce((s, b) => s + monthlySetAside(b), 0)
  return (
    <section className="plan-banner" aria-label="Your plan, a month">
      <div><span>Everyday budgets</span><strong>{euro(monthly)}</strong></div><b aria-hidden>+</b>
      <div><span>Bills to put aside</span><strong>{euro(setAside)}</strong></div><b aria-hidden>=</b>
      <div><span>To plan for, a month</span><strong>{euro(monthly + setAside)}</strong></div>
      <div className="plan-banner-year"><span>A year</span><strong>{euroWhole((monthly + setAside) * 12)}</strong></div>
    </section>
  )
}

const EMOJIS = ['🛒', '🍕', '🚌', '🏠', '💊', '🎮', '🧸', '📦', '👕', '📚', '🐶', '✈️', '🎁', '💡', '📱', '⚽']
const dupMsg = (code?: string, fallback = '') => (code === '23505' ? 'You already have a category with that name.' : fallback)

/* ---------------- Budgets ---------------- */

function BudgetsTab({ bills, bare, onMonthly }: { bills: Bill[]; bare?: boolean; onMonthly?: (cents: number) => void }) {
  const { member } = useAuth()
  const [cats, setCats] = useState<Category[]>([])
  const [sheet, setSheet] = useState<Category | 'new' | null>(null)
  const [showOld, setShowOld] = useState(false)
  const { subs, reload: reloadSubs, error: subsError } = useSubcategories()
  const [subSheet, setSubSheet] = useState<{ cat: Category; sub: Subcategory | null } | null>(null)
  const [budgetErr, setBudgetErr] = useState('')

  const load = () => supabase.from('categories').select('*').order('name').then(r => setCats((r.data ?? []) as Category[]))
  useEffect(() => { void load() }, [])

  const active = cats.filter(c => !c.archived), old = cats.filter(c => c.archived)
  const monthly = active.reduce((s, c) => s + c.budget_cents, 0)
  const setAside = bills.filter(b => !b.archived && !isMonthlyBill(b)).reduce((s, b) => s + monthlySetAside(b), 0) // monthly fees are already inside the everyday budgets
  useEffect(() => { onMonthly?.(monthly) }, [monthly, onMonthly])

  async function setBudget(c: Category, value: string) {
    const n = Number(value.replace(',', '.'))
    if (!Number.isFinite(n) || n < 0 || n > 100000) return
    const cents = Math.round(n * 100)
    if (cents === c.budget_cents) return
    const { error } = await supabase.from('categories').update({ budget_cents: cents }).eq('id', c.id)
    if (!error) { setBudgetErr(''); setCats(cs => cs.map(x => (x.id === c.id ? { ...x, budget_cents: cents } : x))) }
    else { setBudgetErr(budgetProblem(error.message, undefined, c.name) ?? error.message); void load() } // the field goes back to the saved budget
  }

  return (
    <>
      {subsError && <LoadError what="your subcategories" onRetry={() => void reloadSubs()} />}
      {!bare && <section className="card">
        <h2>Your plan</h2>
        <div className="row"><span>Everyday budgets</span><strong>{euro(monthly)} / month</strong></div>
        <div className="row"><span>Bills to put aside (not monthly)</span><strong>{euro(setAside)} / month</strong></div>
        <div className="row item"><span>Total to plan for</span><strong>{euro(monthly + setAside)} / month</strong></div>
        <p className="muted small">That is {euroWhole((monthly + setAside) * 12)} a year. Monthly fees count in the budgets below, in their category. Yearly, half-yearly and quarterly bills are kept apart so one big payment does not wreck a month.</p>
      </section>}

      <section className="card">
        <h2>Monthly budget per category</h2>
        {budgetErr && <p className="error" role="alert">{budgetErr}</p>}
        {active.map(c => {
          const mine = subs.filter(x => x.category_id === c.id)
          const planned = plannedCents(subs, c.id)
          return (
            <div key={c.id} className="catblock">
              <div className="row item">
                <button className="link cat-btn" onClick={() => setSheet(c)} aria-label={`Edit ${c.name}`}>{c.emoji} {c.name} ✎</button>
                <input key={`${c.id}-${c.budget_cents}`} className="amt" inputMode="decimal" aria-label={`${c.name} monthly budget in euros`} defaultValue={(c.budget_cents / 100).toString()} onBlur={e => setBudget(c, e.target.value)} />
              </div>
              {planned > 0 && <p className="muted small subplan">Planned in subcategories {euro(planned)} · <strong>{euro(Math.max(c.budget_cents - planned, 0))} not planned</strong></p>}
              {mine.map(x => (
                <div key={x.id} className="row subrow">
                  <button className="link cat-btn" onClick={() => setSubSheet({ cat: c, sub: x })} aria-label={`Edit subcategory ${x.name}`}>└ {x.name}{x.archived ? ' (archived)' : ''} ✎</button>
                  <span className={x.budget_cents ? '' : 'muted'}>{x.archived ? '' : x.budget_cents ? `${euro(x.budget_cents)} / month` : 'No budget'}</span>
                </div>
              ))}
              <button className="link small addsub" onClick={() => setSubSheet({ cat: c, sub: null })} aria-label={`Add subcategory to ${c.name}`}>＋ Add subcategory</button>
            </div>
          )
        })}
        <button className="primary" onClick={() => setSheet('new')}>＋ Add category</button>
        <p className="muted small">0 means no budget. Kids always log into the same categories.</p>
      </section>

      {old.length > 0 && (
        <section className="card">
          <button className="link" onClick={() => setShowOld(!showOld)}>{showOld ? '▲' : '▼'} Archived categories ({old.length})</button>
          {showOld && old.map(c => (
            <div key={c.id} className="row item">
              <span className="muted">{c.emoji} {c.name}</span>
              <button className="link small" onClick={async () => { await supabase.from('categories').update({ archived: false }).eq('id', c.id); void load() }}>Restore</button>
            </div>
          ))}
        </section>
      )}

      {subSheet && <SubcategorySheet cat={subSheet.cat} sub={subSheet.sub} subs={subs} familyId={member!.family_id} onClose={() => setSubSheet(null)} onDone={() => { setSubSheet(null); void reloadSubs() }} />}
      {sheet && <CategorySheet cat={sheet === 'new' ? null : sheet} familyId={member!.family_id} onClose={() => setSheet(null)} onDone={() => { setSheet(null); void load() }} />}
    </>
  )
}

function CategorySheet({ cat, familyId, onClose, onDone }: { cat: Category | null; familyId: string; onClose: () => void; onDone: () => void }) {
  const { confirm } = useConfirm()
  const [name, setName] = useState(cat?.name ?? '')
  const [emoji, setEmoji] = useState(cat?.emoji ?? '📦')
  const [budget, setBudget] = useState(cat ? (cat.budget_cents / 100).toString() : '0')
  const [err, setErr] = useState('')

  async function save(e: FormEvent) {
    e.preventDefault()
    const n = Number(budget.replace(',', '.'))
    if (!name.trim()) return setErr('Give the category a name.')
    if (!Number.isFinite(n) || n < 0 || n > 100000) return setErr('Budget must be between €0 and €100,000.')
    const row = { name: name.trim(), emoji: emoji.trim() || '📦', budget_cents: Math.round(n * 100) }
    const { error } = cat ? await supabase.from('categories').update(row).eq('id', cat.id) : await supabase.from('categories').insert({ ...row, family_id: familyId })
    if (error) setErr(budgetProblem(error.message, undefined, name.trim() || 'this category') ?? dupMsg(error.code, error.message)); else onDone()
  }
  async function archive() {
    if (!cat || !(await confirm({ title: `Archive "${cat.name}"?`, body: 'Past spending stays in your history, but it disappears from the list when adding expenses.', action: 'Archive category', danger: true }))) return
    const { error } = await supabase.from('categories').update({ archived: true }).eq('id', cat.id)
    if (error) setErr(error.message); else onDone()
  }
  return (
    <Sheet title={cat ? 'Edit category' : 'New category'} onClose={onClose}>
      <form onSubmit={save}>
        <div className="chips">{EMOJIS.map(x => <button type="button" key={x} className={`chip ${emoji === x ? 'on' : ''}`} onClick={() => setEmoji(x)}>{x}</button>)}</div>
        <label>Name<input autoFocus maxLength={40} value={name} onChange={e => setName(e.target.value)} /></label>
        <label>Monthly budget (€)<input inputMode="decimal" value={budget} onChange={e => setBudget(e.target.value)} /></label>
        {err && <p className="error">{err}</p>}
        <button className="primary">Save</button>
        {cat && <button type="button" className="link" onClick={archive}>Archive this category</button>}
      </form>
    </Sheet>
  )
}

function SubcategorySheet({ cat, sub, subs, familyId, onClose, onDone }: { cat: Category; sub: Subcategory | null; subs: Subcategory[]; familyId: string; onClose: () => void; onDone: () => void }) {
  const { confirm } = useConfirm()
  const [name, setName] = useState(sub?.name ?? '')
  const [budget, setBudget] = useState(sub ? (sub.budget_cents / 100).toString() : '')
  const [err, setErr] = useState('')
  const room = roomCents(cat, subs, cat.id, sub?.id)
  const restoring = Boolean(sub?.archived)

  async function save(e: FormEvent) {
    e.preventDefault()
    const n = budget.trim() === '' ? 0 : Number(budget.replace(',', '.'))
    if (!name.trim()) return setErr('Give the subcategory a name.')
    if (!Number.isFinite(n) || n < 0 || n > 100000) return setErr('Budget must be between €0 and €100,000.')
    const cents = Math.round(n * 100)
    if (!restoring && cents > room) return setErr(budgetProblem('subcategory_budget_over', room, cat.name)!)
    const row = { name: name.trim(), budget_cents: cents }
    const { error } = sub ? await supabase.from('subcategories').update(row).eq('id', sub.id) : await supabase.from('subcategories').insert({ ...row, family_id: familyId, category_id: cat.id })
    if (error) setErr(error.code === '23505' ? `${cat.name} already has a subcategory with that name.` : budgetProblem(error.message, room, cat.name) ?? error.message); else onDone()
  }
  async function toggleArchive() {
    if (!sub) return
    if (!sub.archived && !(await confirm({ title: `Archive "${sub.name}"?`, body: 'Its past expenses keep it, but it can no longer be chosen and its budget is freed.', action: 'Archive', danger: true }))) return
    const { error } = await supabase.from('subcategories').update({ archived: !sub.archived }).eq('id', sub.id)
    if (error) setErr(budgetProblem(error.message, room, cat.name) ?? error.message); else onDone()
  }
  return (
    <Sheet title={sub ? `Edit subcategory` : `New subcategory in ${cat.name}`} onClose={onClose}>
      <form onSubmit={save}>
        <label>Name<input autoFocus maxLength={40} value={name} onChange={e => setName(e.target.value)} /></label>
        <label>Monthly budget (€, optional)<input inputMode="decimal" aria-invalid={Boolean(err)} value={budget} onChange={e => setBudget(e.target.value)} /></label>
        <p className="muted small">{cat.budget_cents > 0 ? `${euro(Math.max(room, 0))} is left to plan in ${cat.name} (${euro(cat.budget_cents)} minus what the other subcategories plan).` : `${cat.name} has no budget yet. Set its budget first to give a subcategory one.`}</p>
        {err && <p className="error" role="alert">{err}</p>}
        <button className="primary">Save</button>
        {sub && <button type="button" className="link" onClick={toggleArchive}>{sub.archived ? 'Restore this subcategory' : 'Archive this subcategory'}</button>}
      </form>
    </Sheet>
  )
}

/* ---------------- Yearly bills ---------------- */

function BillsTab({ data }: { data: BillsData }) {
  const wide = useWide()
  const { confirm, notify } = useConfirm()
  const { member } = useAuth()
  const { bills, payments, loading, error, reload } = data
  const [cats, setCats] = useState<Category[]>([])
  const [edit, setEdit] = useState<Bill | 'new' | null>(null)
  const [pay, setPay] = useState<Due | null>(null)
  const [showEnded, setShowEnded] = useState(false)
  const year = new Date().getFullYear()

  useEffect(() => { supabase.from('categories').select('*').order('name').then(r => setCats((r.data ?? []) as Category[])) }, [])
  if (loading) return <p className="muted center-text">Loading…</p>
  if (error) return <p className="error">Could not load bills: {error}. Has the latest SQL migration been run?</p>

  const active = bills.filter(b => !b.archived), ended = bills.filter(b => b.archived)
  const dues = dueList(bills, payments, year)
  const paidTotal = dues.reduce((s, d) => s + (d.paid?.expenses?.amount_cents ?? 0), 0)
  const todo = dues.filter(d => !d.paid)
  const todoTotal = todo.reduce((s, d) => s + d.bill.amount_cents, 0)
  const catOf = (id: string | null) => cats.find(c => c.id === id)
  // what is coming: each bill's next unpaid date, the list of those that are overdue or due within 30 days, and the bills in that order
  const today = new Date()
  const next = nextUnpaid(bills, payments, today)
  const coming = comingUp(bills, payments, today)
  const ordered = [...active].sort((a, b) => (next.get(a.id)?.due ?? '9999-12-31').localeCompare(next.get(b.id)?.due ?? '9999-12-31') || a.name.localeCompare(b.name))
  const short = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('en-IE', { day: 'numeric', month: 'short' })

  async function undo(d: Due) {
    if (!d.paid || !(await confirm({ title: `Undo the payment for "${d.bill.name}"?`, body: 'The expense is removed too.', action: 'Undo payment', danger: true }))) return
    const { error } = await supabase.rpc('unmark_bill_paid', { payment: d.paid.id })
    if (error) await notify(`Could not undo the payment. Nothing was changed. ${error.message}`, 'Payment not undone')
    void reload()
  }
  async function setEnded(b: Bill, archived: boolean) {
    if (archived && !(await confirm({ title: `End "${b.name}"?`, body: 'Payment history is kept. It stops appearing in reminders and plans.', action: 'End this bill', danger: true }))) return
    await supabase.from('bills').update({ archived }).eq('id', b.id)
    void reload()
  }

  return (
    <>
      {active.length > 0 && (
        <section className="card" aria-labelledby="coming-title">
          <div className="row"><h2 id="coming-title">Coming up</h2>{wide && <button onClick={() => setEdit('new')}>Add a bill</button>}</div>
          {coming.length === 0
            ? <p className="muted small">Nothing is due in the next {UPCOMING_DAYS} days. ✓</p>
            : coming.map(({ bill, next: d, more }) => {
              const u = urgency(d.days)
              return (
                <div key={bill.id} className={`row item coming ${u}`} data-urgency={u}>
                  <div>
                    <div><strong>{bill.name}</strong> <span className="muted">{short(d.due)}</span></div>
                    <span className={`urgency ${u}`}>{URGENCY_ICON[u]} {dueText(d.days)}</span>
                    {more > 0 && <span className="muted small"> · +{more} more unpaid</span>}
                  </div>
                  <div className="right">
                    <strong>{euro(bill.amount_cents)}</strong>
                    <div className="coming-actions">{wide && <button className="link small" onClick={() => setEdit(bill)} aria-label={`Edit ${bill.name}`}>Edit</button>}<button onClick={() => setPay(d)} aria-label={`Mark ${bill.name} paid`}>Mark paid</button></div>
                  </div>
                </div>
              )
            })}
        </section>
      )}

      <section className="card">
        <h2>{year} at a glance</h2>
        <div className="tiles">
          <div className="tile"><span className="muted small">Paid so far</span><b>{euroWhole(paidTotal)}</b></div>
          <div className="tile"><span className="muted small">Still to pay</span><b>{euroWhole(todoTotal)}</b></div>
          <div className="tile"><span className="muted small">All bills, per year</span><b>{euroWhole(active.reduce((s, b) => s + yearlyCost(b), 0))}</b></div>
          <div className="tile"><span className="muted small">Put aside monthly</span><b>{euroWhole(active.filter(b => !isMonthlyBill(b)).reduce((s, b) => s + monthlySetAside(b), 0))}</b></div>
        </div>
      </section>

      <p className="muted small">Bills charged every month count as normal spending in the month they are paid. The rest are kept apart from your monthly budgets.</p>
      <button className={active.length ? 'primary has-wide-add' : 'primary'} onClick={() => setEdit('new')}>＋ Add a bill</button>
      {!active.length && <section className="card"><p className="muted">Add things like car insurance, home insurance, road tax or a yearly subscription. You will see when each is due, mark it paid, and the money counts in the yearly overview.</p></section>}

      {ordered.map(b => {
        const n = next.get(b.id)
        const u = n ? urgency(n.days) : null
        return (
        <section key={b.id} className="card bill" data-urgency={u ?? 'none'}>
          <div className="row"><h2>{b.name}</h2><strong>{euro(b.amount_cents)}</strong></div>
          {n && u !== 'later' && <p className="bill-next"><span className={`urgency ${u}`}>{URGENCY_ICON[u!]} {dueText(n.days)}</span> <span className="muted small">{short(n.due)}</span></p>}
          {n && u === 'later' && <p className="muted small bill-next">Next due {short(n.due)}</p>}
          {!n && <p className="muted small bill-next">✓ Nothing left to pay</p>}
          <p className="muted small">{FREQ[b.times_per_year]} · {catOf(b.category_id) ? `${catOf(b.category_id)!.emoji} ${catOf(b.category_id)!.name}` : 'No category'} · {isMonthlyBill(b) ? 'counts in your monthly budget' : `${euro(monthlySetAside(b))} a month to put aside`}</p>
          {dues.filter(d => d.bill.id === b.id).map(d => {
            const isNext = n?.due === d.due
            return (
            <div key={d.due} className={`row item ${isNext && u ? `next ${u}` : ''}`} data-next={isNext ? 'true' : undefined}>
              <div>
                <div className={isNext ? 'due-date next-date' : 'due-date'}>{short(d.due)}</div>
                {d.paid
                  ? <span className="tag ok">✓ Paid {euro(d.paid.expenses?.amount_cents ?? 0)}{d.paid.expenses && ` on ${new Date(d.paid.expenses.spent_on + 'T12:00:00').toLocaleDateString('en-IE', { day: 'numeric', month: 'short' })}`}</span>
                  : <span className={`urgency ${urgency(d.days)}`}>{URGENCY_ICON[urgency(d.days)]} {dueText(d.days)}</span>}
              </div>
              {d.paid ? <button className="link small" onClick={() => undo(d)}>Undo</button> : <button onClick={() => setPay(d)}>Mark paid</button>}
            </div>
            )
          })}
          <div className="btn-row"><button onClick={() => setEdit(b)}>Edit</button><button onClick={() => setEnded(b, true)}>End bill</button></div>
        </section>
        )
      })}

      {ended.length > 0 && (
        <section className="card">
          <button className="link" onClick={() => setShowEnded(!showEnded)}>{showEnded ? '▲' : '▼'} Ended bills ({ended.length})</button>
          {showEnded && ended.map(b => <div key={b.id} className="row item"><span className="muted">{b.name}</span><button className="link small" onClick={() => setEnded(b, false)}>Restart</button></div>)}
        </section>
      )}

      {edit && <BillSheet bill={edit === 'new' ? null : edit} cats={cats.filter(c => !c.archived)} familyId={member!.family_id} onClose={() => setEdit(null)} onDone={() => { setEdit(null); void reload() }} />}
      {pay && <PaySheet due={pay} onClose={() => setPay(null)} onDone={() => { setPay(null); void reload() }} />}
    </>
  )
}

function BillSheet({ bill, cats, familyId, onClose, onDone }: { bill: Bill | null; cats: Category[]; familyId: string; onClose: () => void; onDone: () => void }) {
  const { confirm } = useConfirm()
  const [name, setName] = useState(bill?.name ?? '')
  const [cat, setCat] = useState(bill?.category_id ?? '')
  const [amount, setAmount] = useState(bill ? (bill.amount_cents / 100).toString() : '')
  const [times, setTimes] = useState<number>(bill?.times_per_year ?? 1)
  const [month, setMonth] = useState(bill?.due_month ?? new Date().getMonth() + 1)
  const [day, setDay] = useState(String(bill?.due_day ?? 1))
  const [tag, setTag] = useState<string>(bill?.tag_id ?? '')
  const [subPick, setSubPick] = useState<string>(bill?.subcategory_id ?? '')
  const { subs, create: createSub } = useSubcategories()
  const subChoices = subs.filter(x => x.category_id === cat && (!x.archived || x.id === bill?.subcategory_id))
  const sub = subChoices.some(x => x.id === subPick) ? subPick : ''
  const { tags, create: createTag } = useTags()
  const [err, setErr] = useState('')
  const [warn, setWarn] = useState<{ n: number; total: number } | null>(null) // a monthly bill about to become yearly: its recorded payments would go
  const [del, setDel] = useState<{ n: number; total: number } | null>(null) // the person asked to delete this bill: what happens to its payments
  const [busy, setBusy] = useState(false)

  async function startDelete() {
    if (!bill) return
    setErr(''); setWarn(null)
    const { data, error } = await supabase.from('bill_payments').select('id, expenses(amount_cents)').eq('bill_id', bill.id)
    if (error) return setErr(error.message)
    const n = data?.length ?? 0
    if (n === 0) { if (await confirm({ title: `Delete "${bill.name}"?`, body: 'It has no recorded payments. This cannot be undone.', action: 'Delete bill', danger: true })) await finishDelete(true); return }
    setDel({ n, total: (data ?? []).reduce((a, p) => a + Number((p.expenses as { amount_cents?: number } | null)?.amount_cents ?? 0), 0) })
  }
  async function finishDelete(keep: boolean) {
    if (!bill) return
    setBusy(true); setErr('')
    const { error } = await supabase.rpc('delete_bill', { bill: bill.id, keep_payments: keep })
    setBusy(false)
    if (error) { setDel(null); setErr(error.message) } else onDone()
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    const cents = parseEuro(amount), d = Number(day)
    if (!name.trim()) return setErr('Give the bill a name.')
    if (!cents) return setErr('Enter the amount of one payment.')
    if (!Number.isInteger(d) || d < 1 || d > 31) return setErr('Day must be between 1 and 31.')
    // Monthly to yearly: the payments recorded for it (counted as everyday spending) are removed by the database. Ask first, with the numbers.
    if (bill && bill.times_per_year === 12 && times === 1 && !warn) {
      const { data, error } = await supabase.from('bill_payments').select('id, expenses(amount_cents)').eq('bill_id', bill.id)
      if (error) return setErr(error.message)
      const n = data?.length ?? 0
      if (n > 0) { setErr(''); return setWarn({ n, total: (data ?? []).reduce((s, p) => s + Number((p.expenses as { amount_cents?: number } | null)?.amount_cents ?? 0), 0) }) }
    }
    await commit(cents, d)
  }

  async function commit(cents: number, d: number) {
    setBusy(true); setErr('')
    const row = { name: name.trim(), category_id: cat || null, amount_cents: cents, times_per_year: times, due_month: month, due_day: d, tag_id: tag || null, subcategory_id: sub || null }
    const { error } = bill ? await supabase.from('bills').update(row).eq('id', bill.id) : await supabase.from('bills').insert({ ...row, family_id: familyId })
    setBusy(false)
    if (error) { setWarn(null); setErr(error.message) } else onDone()
  }
  return (
    <Sheet title={bill ? 'Edit bill' : 'New yearly bill'} onClose={onClose}>
      <form onSubmit={save}>
        <label>Name<input autoFocus maxLength={60} placeholder="Car insurance" value={name} onChange={e => setName(e.target.value)} /></label>
        <label>Amount of one payment (€)<input inputMode="decimal" placeholder="620" value={amount} onChange={e => setAmount(e.target.value)} /></label>
        <label>How often<select value={times} onChange={e => { setTimes(Number(e.target.value)); setWarn(null) }}>{Object.entries(FREQ).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <div className="btn-row">
          <label style={{ flex: 2 }}>{times === 1 ? 'Due in' : 'First due in'}<select value={month} onChange={e => setMonth(Number(e.target.value))}>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select></label>
          <label style={{ flex: 1 }}>Day<input inputMode="numeric" value={day} onChange={e => setDay(e.target.value.replace(/\D/g, ''))} /></label>
        </div>
        <label>Category<select value={cat} onChange={e => setCat(e.target.value)}><option value="">None</option>{cats.map(c => <option key={c.id} value={c.id}>{c.emoji} {c.name}</option>)}</select></label>
        {cat && <SubcategoryPicker id="bill-sub-label" choices={subChoices} value={sub} onChange={setSubPick} onCreate={n => createSub(cat, n)} />}
        <TagPicker tags={tags} value={tag} onChange={setTag} onCreate={createTag} label="Tag for its payments (optional)" />
        {err && <p className="error">{err}</p>}
        {warn && bill ? (
          <div className="warnbox" role="alertdialog" aria-labelledby="yearly-warn">
            <strong id="yearly-warn">Remove {warn.n} {warn.n === 1 ? 'payment' : 'payments'}?</strong>
            <p className="small">"{bill.name}" is a monthly bill, and {warn.n === 1 ? 'one payment' : `${warn.n} payments`} ({euro(warn.total)} in total) {warn.n === 1 ? 'was' : 'were'} recorded as expenses. A yearly bill is not counted in your monthly spending, so changing it to yearly removes {warn.n === 1 ? 'that expense' : `all ${warn.n} of them`}. {warn.n === 1 ? 'It disappears' : 'They disappear'} from Home, Review and the yearly overview. This cannot be undone.</p>
            <button type="button" className="danger-btn" disabled={busy} onClick={() => void commit(parseEuro(amount) ?? 0, Number(day))}>{busy ? 'Removing…' : `Remove ${warn.n === 1 ? 'the payment' : `${warn.n} payments`} and change to yearly`}</button>
            <button type="button" disabled={busy} onClick={() => { setWarn(null); setTimes(12) }}>Keep it monthly</button>
          </div>
        ) : del && bill ? (
          <div className="warnbox" role="alertdialog" aria-labelledby="delete-warn">
            <strong id="delete-warn">Delete "{bill.name}"?</strong>
            <p className="small">{del.n === 1 ? 'One payment' : `${del.n} payments`} ({euro(del.total)} in total) {del.n === 1 ? 'was' : 'were'} recorded for this bill as expenses. What should happen to {del.n === 1 ? 'it' : 'them'}?</p>
            <button type="button" className="primary" disabled={busy} onClick={() => void finishDelete(true)}>{busy ? 'Deleting…' : bill.times_per_year === 12 ? `Delete the bill, keep ${del.n === 1 ? 'the payment' : 'the payments'} as everyday spending` : `Convert to ${del.n === 1 ? 'an annual fee' : 'annual fees'}: delete the bill, keep ${del.n === 1 ? 'the payment' : 'the payments'}`}</button>
            <p className="muted small">{bill.times_per_year === 12 ? 'They stay in the months they were paid, and can be edited like any expense.' : 'They stay in the years they were paid, still kept apart from monthly spending, and can be edited like any expense.'}</p>
            <button type="button" className="danger-btn" disabled={busy} onClick={() => void finishDelete(false)}>Delete the bill and {del.n === 1 ? 'its payment' : `its ${del.n} payments`}</button>
            <button type="button" disabled={busy} onClick={() => setDel(null)}>Keep the bill</button>
          </div>
        ) : <button className="primary" disabled={busy}>Save</button>}
        {bill && !warn && !del && <button type="button" className="link danger" onClick={() => void startDelete()}>Delete this bill</button>}
      </form>
    </Sheet>
  )
}

function PaySheet({ due, onClose, onDone }: { due: Due; onClose: () => void; onDone: () => void }) {
  const [amount, setAmount] = useState((due.bill.amount_cents / 100).toString())
  const [paidOn, setPaidOn] = useState(today())
  const [err, setErr] = useState('')
  async function save(e: FormEvent) {
    e.preventDefault()
    const cents = parseEuro(amount)
    if (!cents) return setErr('Enter the amount you paid.')
    const { error } = await supabase.rpc('mark_bill_paid', { bill: due.bill.id, due: due.due, cents, paid: paidOn })
    if (error) setErr(error.message); else onDone()
  }
  return (
    <Sheet title={`${due.bill.name}: mark paid`} onClose={onClose}>
      <form onSubmit={save}>
        <p className="muted">Due {due.due}. This adds an expense, so it shows in your yearly overview.</p>
        <label>Amount paid (€)<input autoFocus inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} /></label>
        <label>Paid on<input type="date" max={today()} value={paidOn} onChange={e => setPaidOn(e.target.value)} /></label>
        {err && <p className="error">{err}</p>}
        <button className="primary">Mark as paid</button>
      </form>
    </Sheet>
  )
}
