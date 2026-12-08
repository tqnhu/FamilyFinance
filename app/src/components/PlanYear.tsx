import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth'
import { euro, euroWhole, parseEuro } from '../lib/money'
import { MONTHS, type Bill, type Payment } from '../lib/bills'
import { budgetLines, feeLines, freshPlan, groupFees, planChanges, planFee, planMonths, planYears, type Basis, type BudgetLine, type FeeLine, type PlanState } from '../lib/nextYear'
import type { Category } from '../lib/types'
import type { SummaryRow } from '../lib/year'
import { useWide } from '../lib/media'
import { useConfirm } from './Confirm'
import LoadError from './LoadError'
import Sheet from './Sheet'

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const signed = (cents: number) => (cents === 0 ? 'Same' : `${cents > 0 ? '+' : '−'}${euroWhole(Math.abs(cents))}`)

/** Plan, Year tab: a suggested plan for next year from this year's figures. Yearly fees and bills first, then the everyday budgets; every line can be changed. */
export default function PlanYear({ bills, payments, reload }: { bills: Bill[]; payments: Payment[]; reload: () => Promise<void> }) {
  const { member } = useAuth()
  const wide = useWide(900)
  const { confirm } = useConfirm()
  const now = useMemo(() => new Date(), [])
  const { base, plan } = planYears(now)
  const draftKey = `ff.nextyear.${member?.family_id ?? ''}.${plan}`

  const [cats, setCats] = useState<Category[]>([])
  const [rows, setRows] = useState<SummaryRow[]>([])
  const [feeExp, setFeeExp] = useState<{ note: string | null; amount_cents: number; spent_on: string; category_id: string | null; bill_id: string | null }[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)
  const [st, setSt] = useState<PlanState>(() => {
    try { return { ...freshPlan(), ...(JSON.parse(localStorage.getItem(draftKey) ?? 'null') ?? {}) } } catch { return freshPlan() }
  })
  const [sheet, setSheet] = useState<{ kind: 'fee'; line: FeeLine } | { kind: 'budget'; line: BudgetLine } | null>(null)
  const [own, setOwn] = useState(false)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState('')
  const [writeError, setWriteError] = useState('')

  useEffect(() => { try { localStorage.setItem(draftKey, JSON.stringify(st)) } catch { /* a draft is only a convenience */ } }, [st, draftKey])

  const load = useCallback(async () => {
    setLoading(true)
    const [c, s, f] = await Promise.all([
      supabase.from('categories').select('*'),
      supabase.rpc('year_summary', { y: base }),
      supabase.from('expenses').select('note, amount_cents, spent_on, category_id, bill_id').eq('annual_fee', true).gte('spent_on', `${base}-01-01`).lt('spent_on', `${base + 1}-01-01`),
    ])
    if (c.error || s.error || f.error) setError((c.error ?? s.error ?? f.error)!.message)
    else { setError(''); setCats((c.data ?? []) as Category[]); setRows((s.data ?? []) as SummaryRow[]); setFeeExp((f.data ?? []) as typeof feeExp) }
    setLoading(false)
  }, [base])
  useEffect(() => { void load() }, [load, version])

  const lines = useMemo(() => feeLines(bills, payments, feeExp, base), [bills, payments, feeExp, base])
  const groups = useMemo(() => groupFees(lines, cats), [lines, cats])
  const budgets = useMemo(() => budgetLines(cats, rows, now, base, st.basis), [cats, rows, now, base, st.basis])
  const out = useMemo(() => new Set(st.out), [st.out])

  if (member?.role !== 'parent') return <p className="muted">Only parents can plan the year.</p>
  if (error) return <LoadError what="the year plan" onRetry={() => setVersion(v => v + 1)} />
  if (loading) return <p className="muted center-text">Loading…</p>
  if (!lines.length && !budgets.length) return <section className="card"><h2>Your plan for {plan}</h2><p className="muted">Nothing to suggest yet. Once the family has spent some money and added bills, this page suggests next year's plan from them.</p></section>

  const feeCents = (l: FeeLine) => planFee(l, st.pct, st.fee[l.key])
  const dueOf = (l: FeeLine) => st.due[l.key] ?? l.dueMonths[0]
  const budgetCents = (b: BudgetLine) => st.budget[b.id] ?? b.suggestCents
  const patch = (p: Partial<PlanState>) => { setDone(''); setSt(s => ({ ...s, ...p })) }
  const setFee = (l: FeeLine, cents: number) => patch({ fee: { ...st.fee, [l.key]: cents } })
  const setDue = (l: FeeLine, m: number) => patch({ due: { ...st.due, [l.key]: m } })
  const toggleOut = (l: FeeLine) => patch({ out: out.has(l.key) ? st.out.filter(k => k !== l.key) : [...st.out, l.key] })
  const setBudget = (b: BudgetLine, cents: number) => patch({ budget: { ...st.budget, [b.id]: cents } })

  const live = lines.filter(l => !out.has(l.key))
  const feesPlan = live.reduce((s, l) => s + feeCents(l), 0), feesBase = lines.reduce((s, l) => s + l.baseCents, 0)
  const everydayPlan = budgets.reduce((s, b) => s + budgetCents(b), 0), everydayNow = budgets.reduce((s, b) => s + b.nowCents, 0)
  const everydayBase = budgets.reduce((s, b) => s + b.avgCents, 0)
  const yearPlanTotal = everydayPlan * 12 + feesPlan, yearBaseTotal = everydayBase * 12 + feesBase
  const diff = yearPlanTotal - yearBaseTotal
  const complete = (budgets[0]?.months ?? 12) === 12
  const months = planMonths(live.map(l => ({ dueMonths: st.due[l.key] ? [st.due[l.key]] : l.dueMonths, cents: feeCents(l) })), everydayPlan)
  const monthTotal = (m: { everyday: number; bills: number }) => m.everyday + m.bills
  const top = Math.max(...months.map(monthTotal), 1)
  const heavy = months.reduce((a, m) => (monthTotal(m) > monthTotal(a) ? m : a), months[0])
  const average = Math.round(yearPlanTotal / 12)
  const changes = planChanges(lines, budgets, st)
  const nothingToDo = !changes.budgets.length && !changes.bills.length && !changes.newBills.length
  const H = wide ? 130 : 100

  async function use() {
    const parts = [
      changes.budgets.length && `set ${changes.budgets.length} budget${changes.budgets.length === 1 ? '' : 's'} to the new amounts`,
      changes.bills.length && `change ${changes.bills.length} bill${changes.bills.length === 1 ? '' : 's'}`,
      changes.newBills.length && `add ${changes.newBills.length} yearly bill${changes.newBills.length === 1 ? '' : 's'} (${changes.newBills.map(b => b.name).join(', ')})`,
    ].filter(Boolean).join(', ')
    if (!(await confirm({ title: `Use the plan for ${plan}?`, body: `This will ${parts}. Budgets change straight away, so this month uses them too. You can change them again in Plan afterwards.`, action: `Use the plan for ${plan}` }))) return
    setBusy(true); setWriteError('')
    let n = 0
    try {
      for (const b of changes.budgets) { const r = await supabase.from('categories').update({ budget_cents: b.cents }).eq('id', b.id); if (r.error) throw r.error; n++ }
      for (const b of changes.bills) {
        const fields: { amount_cents?: number; due_month?: number } = {}
        if (b.amount_cents !== undefined) fields.amount_cents = b.amount_cents
        if (b.due_month !== undefined) fields.due_month = b.due_month
        const r = await supabase.from('bills').update(fields).eq('id', b.id); if (r.error) throw r.error; n++
      }
      for (const b of changes.newBills) { const r = await supabase.from('bills').insert({ ...b, family_id: member!.family_id }); if (r.error) throw r.error; n++ }
    } catch (e) {
      setWriteError(`${(e as Error).message}. ${n} of ${changes.budgets.length + changes.bills.length + changes.newBills.length} changes were saved before it stopped; you can press the button again.`)
      setBusy(false); void reload(); setVersion(v => v + 1); return
    }
    setBusy(false); setSt(freshPlan()); setDone(`The plan for ${plan} is in: ${parts}.`)
    await reload(); setVersion(v => v + 1)
  }

  /* ---------- pieces ---------- */
  const chips = (items: { label: string; on: boolean; go: () => void }[]) => (
    <div className="chips ny-chips">{items.map(i => <button key={i.label} type="button" className={`chip ${i.on ? 'on' : ''}`} aria-pressed={i.on} onClick={i.go}>{i.label}</button>)}</div>
  )
  const pctChips = (
    <>
      {chips([{ label: `Same as ${base}`, on: st.pct === 0 && !own, go: () => { setOwn(false); patch({ pct: 0 }) } }, { label: '+2%', on: st.pct === 2 && !own, go: () => { setOwn(false); patch({ pct: 2 }) } },
        { label: '+3%', on: st.pct === 3 && !own, go: () => { setOwn(false); patch({ pct: 3 }) } }, { label: 'Own', on: own, go: () => setOwn(true) }])}
      {own && <label className="ny-own">Raise every amount by (%)<input inputMode="decimal" aria-label="Own percentage" defaultValue={st.pct || ''} onBlur={e => { const v = Number(e.target.value.replace(',', '.')); if (Number.isFinite(v) && v >= 0 && v <= 50) patch({ pct: v }) }} /></label>}
    </>
  )
  const basisChips = chips(([['average', 'Average'], ['busiest', 'Busiest months'], ['current', "Today's budget"]] as [Basis, string][]).map(([b, label]) => ({ label, on: st.basis === b, go: () => patch({ basis: b, budget: {} }) })))
  const amt = (label: string, cents: number, set: (c: number) => void) => (
    <input key={cents} className="amt" inputMode="decimal" aria-label={label} defaultValue={(cents / 100).toFixed(2)}
      onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
      onBlur={e => { const v = parseEuro(e.target.value); if (v === null || v < 0) e.target.value = (cents / 100).toFixed(2); else if (v !== cents) set(v) }} />
  )
  const pencil = (label: string, go: () => void) => <button type="button" className="ny-pen" aria-label={label} onClick={go}>✎</button>

  const feeRow = (l: FeeLine) => {
    const cents = feeCents(l), left = out.has(l.key), edited = st.fee[l.key] !== undefined
    const dueText = l.dueMonths.map(m => MONTHS[m - 1]).join(', ')
    return (
      <li key={l.key} className={`ny-row ${left ? 'ny-out' : ''}`}>
        <div className="ny-name">
          <b>{l.name}</b> <span className={`ny-pill ${l.kind === 'fee' ? 'fee' : ''}`}>{l.kind === 'fee' ? 'Annual fee' : 'Bill'}</span>
          <span className="muted small">{wide ? '' : `${dueText} · `}{left ? `Left out of ${plan}` : edited ? 'Changed by you' : l.kind === 'fee' ? 'Becomes a bill when you use the plan' : ''}{wide ? '' : ` · paid ${euroWhole(l.baseCents)} in ${base}`}</span>
        </div>
        {wide && <span className="ny-due">{st.due[l.key] ? MONTHS[st.due[l.key] - 1] : dueText}</span>}
        {wide && <span className="ny-old">{euroWhole(l.baseCents)}</span>}
        {wide
          ? (left ? <button type="button" className="link small" onClick={() => toggleOut(l)}>Put back</button> : amt(`${l.name} in ${plan}`, cents, c => setFee(l, c)))
          : <span className="ny-plan"><b>{left ? '–' : euroWhole(cents)}</b><span className="muted small">{left ? '' : signed(cents - l.baseCents)}</span></span>}
        {wide && <span className="ny-chg muted small">{left ? '' : signed(cents - l.baseCents)}</span>}
        {!wide && pencil(`Change ${l.name}`, () => setSheet({ kind: 'fee', line: l }))}
        {wide && !left && <button type="button" className="link small ny-leave" aria-label={`Leave ${l.name} out of ${plan}`} onClick={() => toggleOut(l)}>Leave out</button>}
      </li>
    )
  }

  const feesCard = (
    <section className="card ny-card" aria-labelledby="ny-fees">
      <div className="row"><h2 id="ny-fees">Yearly fees and bills</h2><b className="ny-total">{euroWhole(feesPlan)}</b></div>
      <p className="muted small">What was paid once, twice or four times in {base}, grouped by category, each in the month it falls due.{wide ? ' Type a new amount to change a line.' : ''}</p>
      {!wide && pctChips}
      {!lines.length && <p className="muted">No yearly bills or annual fees in {base}. Add a bill under Bills, or tick "Annual fee" on an expense, and it shows here.</p>}
      {wide && lines.length > 0 && <div className="ny-th" aria-hidden="true"><span>Bill or fee</span><span>Due</span><span>Paid {base}</span><span>Plan {plan}</span><span>Change</span><span /></div>}
      {groups.map(g => {
        const planSum = g.lines.filter(l => !out.has(l.key)).reduce((s, l) => s + feeCents(l), 0)
        return (
          <div key={g.categoryId ?? 'none'} className="ny-group">
            <div className="ny-head"><b>{g.emoji} {g.name}</b> <span className="muted small">{g.lines.length} {g.lines.length === 1 ? 'line' : 'lines'}</span>
              <span className="ny-head-sum"><b>{euroWhole(planSum)}</b> <span className="muted small">was {euroWhole(g.baseCents)}</span></span></div>
            <ul className="ny-list">{g.lines.map(feeRow)}</ul>
          </div>
        )
      })}
    </section>
  )

  const budgetRow = (b: BudgetLine) => {
    const cents = budgetCents(b)
    return (
      <li key={b.id} className="ny-row ny-brow">
        <div className="ny-name"><b>{b.emoji} {b.name}</b><span className="muted small">{wide ? b.reason : `Spent ${euroWhole(b.avgCents)} a month, ${b.reason.charAt(0).toLowerCase()}${b.reason.slice(1)}`}</span></div>
        {wide && <span className="ny-old">{euroWhole(b.nowCents)}</span>}
        {wide && <span className="ny-old">{euroWhole(b.avgCents)}</span>}
        {wide ? amt(`${b.name} budget in ${plan}`, cents, c => setBudget(b, c))
          : <span className="ny-plan"><b>{euroWhole(cents)}</b><span className="muted small">now {euroWhole(b.nowCents)} · {signed(cents - b.nowCents)}</span></span>}
        {wide && <span className="ny-chg muted small">{signed(cents - b.nowCents)}</span>}
        {!wide && pencil(`Change ${b.name}`, () => setSheet({ kind: 'budget', line: b }))}
      </li>
    )
  }
  const basisText = st.basis === 'average' ? `The average spent a month in ${base}, rounded up to the next €10.` : st.basis === 'busiest' ? `The average of the three busiest months in ${base}, rounded up to the next €10.` : "Today's budgets, unchanged. Change any line yourself."
  const budgetsCard = (
    <section className="card ny-card" aria-labelledby="ny-bud">
      <div className="row"><h2 id="ny-bud">Everyday budgets</h2><b className="ny-total">{euroWhole(everydayPlan)} a month</b></div>
      <p className="muted small">{basisText} {everydayPlan === everydayNow ? `The total stays ${euroWhole(everydayNow)}, moved to where the money goes.` : `The total goes from ${euroWhole(everydayNow)} to ${euroWhole(everydayPlan)} a month.`}</p>
      {!wide && basisChips}
      {!budgets.length && <p className="muted">No budgets or spending in {base} yet.</p>}
      {budgets.length > 0 && wide && <div className="ny-th ny-thb" aria-hidden="true"><span>Category</span><span>Budget now</span><span>Spent a month</span><span>Plan {plan}</span><span>Change</span></div>}
      <ul className="ny-list">{budgets.map(budgetRow)}</ul>
    </section>
  )

  const summaryCard = (
    <section className="card ny-card ny-main" aria-labelledby="ny-sum">
      <h2 id="ny-sum">Your plan for {plan}</h2>
      {!wide && <p className="muted small">Suggested from what the family spent in {base}. Change any line, then use it.</p>}
      <div className="ny-nums">
        <div><span className="muted small">{plan} plan</span><b>{euroWhole(yearPlanTotal)}</b></div>
        <div><span className="muted small">A month</span><b>{euroWhole(average)}</b></div>
        <div><span className="muted small">{complete ? `${base} spent` : `${base} at this pace`}</span><b>{euroWhole(yearBaseTotal)}</b></div>
        {wide && <div><span className="muted small">Put aside a month</span><b>{euroWhole(Math.round(feesPlan / 12))}</b></div>}
      </div>
      {yearBaseTotal > 0 && <p className="muted small">{diff === 0 ? `The same as ${base}.` : `${euroWhole(Math.abs(diff))} (${(Math.abs(diff) / yearBaseTotal * 100).toFixed(1)}%) ${diff > 0 ? 'more' : 'less'} than ${base}.`}</p>}
    </section>
  )
  const tweakCard = (
    <section className="card ny-card" aria-labelledby="ny-tweak">
      <h2 id="ny-tweak">Change the suggestion</h2>
      <p className="muted small">Yearly fees, add to last year's amount</p>{pctChips}
      <p className="muted small">Everyday budgets, base them on</p>{basisChips}
    </section>
  )
  const chartCard = (
    <section className="card ny-card" aria-labelledby="ny-chart">
      <div className="row"><h2 id="ny-chart">{plan}, month by month</h2><span className="muted small">Heaviest: {MONTH_NAMES[heavy.month - 1]}</span></div>
      <div className="py-chart ny-chart" style={{ height: H }}>
        <div className="py-line" style={{ bottom: Math.round(average / top * (H - 22)) }} aria-hidden />
        {months.map(m => {
          const names = live.filter(l => (st.due[l.key] ? [st.due[l.key]] : l.dueMonths).includes(m.month)).map(l => l.name)
          return (
            <div key={m.month} className="py-col" role="img" aria-label={`${MONTH_NAMES[m.month - 1]}: ${euroWhole(monthTotal(m))}${m.bills ? `, including ${euroWhole(m.bills)} of yearly bills: ${names.join(', ')}` : ''}`}>
              <span className="py-bill" style={{ height: Math.round(m.bills / top * (H - 22)) }} />
              <span className="py-day" style={{ height: Math.round(m.everyday / top * (H - 22)) }} />
            </div>
          )
        })}
      </div>
      <div className="py-months" aria-hidden>{MONTHS.map(m => <span key={m}>{m.slice(0, wide ? 3 : 1)}</span>)}</div>
      <p className="py-legend ny-legend"><span><i className="py-day" /> Everyday</span><span><i className="py-bill" /> Yearly fees and bills</span><span><i className="ny-dash" /> Average {euroWhole(average)}</span></p>
      {feesPlan > 0 && <p className="muted small">Put aside {euroWhole(Math.round(feesPlan / 12))} a month and {MONTH_NAMES[heavy.month - 1]} is no surprise.</p>}
    </section>
  )
  const useCard = (
    <section className="card ny-card ny-main" aria-labelledby="ny-use">
      <h2 id="ny-use">Use this plan</h2>
      {done && <p className="notice" role="status">{done}</p>}
      {writeError && <p className="error" role="alert">{writeError}</p>}
      <p className="muted small">{nothingToDo ? 'Nothing differs from what is in Plan now.' : `This sets ${changes.budgets.length} budget${changes.budgets.length === 1 ? '' : 's'} to the new amounts (${budgets.length - changes.budgets.length} stay as they are)${changes.bills.length ? `, changes ${changes.bills.length} bill${changes.bills.length === 1 ? '' : 's'}` : ''}${changes.newBills.length ? ` and adds ${changes.newBills.length} yearly bill${changes.newBills.length === 1 ? '' : 's'}, ${changes.newBills.map(b => b.name).join(', ')}` : ''}. Nothing changes until you press the button. Only parents can do this.`}</p>
      <button className="primary" disabled={busy || nothingToDo} onClick={() => void use()}>{busy ? 'Saving…' : `Use this plan for ${plan}`}</button>
      <button type="button" onClick={() => { setOwn(false); setDone(''); setSt(freshPlan()) }}>Start again from the suggestion</button>
    </section>
  )

  return (
    <div className={wide ? 'ny ny-wide' : 'ny'}>
      {wide
        ? <><div className="ny-left">{feesCard}{budgetsCard}</div><div className="ny-right">{summaryCard}{tweakCard}{chartCard}{useCard}</div></>
        : <>{summaryCard}{feesCard}{budgetsCard}{chartCard}{useCard}</>}
      {sheet?.kind === 'fee' && <FeeSheet line={sheet.line} base={base} plan={plan} cents={feeCents(sheet.line)} due={dueOf(sheet.line)} left={out.has(sheet.line.key)} pct={st.pct}
        onClose={() => setSheet(null)} onSave={(c, m) => { setFee(sheet.line, c); if (sheet.line.times === 1) setDue(sheet.line, m); setSheet(null) }} onLeave={() => { toggleOut(sheet.line); setSheet(null) }} />}
      {sheet?.kind === 'budget' && <BudgetSheet line={sheet.line} cents={budgetCents(sheet.line)} suggest={sheet.line.suggestCents} onClose={() => setSheet(null)} onSave={c => { setBudget(sheet.line, c); setSheet(null) }} />}
    </div>
  )
}

/** Phone: change one yearly bill or fee. */
function FeeSheet({ line, base, plan, cents, due, left, pct, onClose, onSave, onLeave }: { line: FeeLine; base: number; plan: number; cents: number; due: number; left: boolean; pct: number; onClose: () => void; onSave: (cents: number, month: number) => void; onLeave: () => void }) {
  const [amount, setAmount] = useState((cents / 100).toFixed(2)), [month, setMonth] = useState(due), [err, setErr] = useState('')
  const typed = parseEuro(amount)
  const up3 = planFee(line, 3)
  function submit(e: FormEvent) { e.preventDefault(); if (typed === null || typed < 0) return setErr('Type the amount in euros.'); onSave(typed, month) }
  return (
    <Sheet title={`${line.name} in ${plan}`} onClose={onClose}>
      <form onSubmit={submit}>
        <p className="muted small">{line.kind === 'fee' ? 'Annual fee' : 'Bill'} · paid {euro(line.baseCents)} in {base}{pct ? ` · the suggestion adds ${pct}%` : ''}</p>
        <label>Amount for {plan} (€)<input autoFocus inputMode="decimal" value={amount} onChange={e => { setAmount(e.target.value); setErr('') }} /></label>
        <div className="chips ny-chips">
          <button type="button" className={`chip ${typed === line.baseCents ? 'on' : ''}`} onClick={() => setAmount((line.baseCents / 100).toFixed(2))}>Same as {base}</button>
          <button type="button" className={`chip ${typed === up3 ? 'on' : ''}`} onClick={() => setAmount((up3 / 100).toFixed(2))}>+3% = {euroWhole(up3)}</button>
        </div>
        {line.times === 1 && <label>Due in<select value={month} onChange={e => setMonth(Number(e.target.value))}>{MONTH_NAMES.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select></label>}
        {typed !== null && <p className="ny-effect">That is {euro(Math.round(typed / 12))} a month to put aside{typed !== line.baseCents ? `, ${euro(Math.abs(Math.round((typed - line.baseCents) / 12)))} ${typed > line.baseCents ? 'more' : 'less'} than with last year's amount` : ''}.</p>}
        {err && <p className="error">{err}</p>}
        <button className="primary">Save</button>
        <button type="button" onClick={onLeave}>{left ? `Put back into ${plan}` : `Leave this out of ${plan}`}</button>
      </form>
    </Sheet>
  )
}

/** Phone: change one everyday budget. */
function BudgetSheet({ line, cents, suggest, onClose, onSave }: { line: BudgetLine; cents: number; suggest: number; onClose: () => void; onSave: (cents: number) => void }) {
  const [amount, setAmount] = useState((cents / 100).toFixed(2)), [err, setErr] = useState('')
  const typed = parseEuro(amount)
  function submit(e: FormEvent) { e.preventDefault(); if (typed === null || typed < 0) return setErr('Type the amount in euros.'); onSave(typed) }
  return (
    <Sheet title={`${line.name} budget`} onClose={onClose}>
      <form onSubmit={submit}>
        <p className="muted small">Spent {euro(line.avgCents)} a month · {line.reason.charAt(0).toLowerCase()}{line.reason.slice(1)} · budget now {euro(line.nowCents)}</p>
        <label>Budget a month (€)<input autoFocus inputMode="decimal" value={amount} onChange={e => { setAmount(e.target.value); setErr('') }} /></label>
        <div className="chips ny-chips">
          <button type="button" className={`chip ${typed === suggest ? 'on' : ''}`} onClick={() => setAmount((suggest / 100).toFixed(2))}>Suggestion {euroWhole(suggest)}</button>
          <button type="button" className={`chip ${typed === line.nowCents ? 'on' : ''}`} onClick={() => setAmount((line.nowCents / 100).toFixed(2))}>Keep {euroWhole(line.nowCents)}</button>
        </div>
        {err && <p className="error">{err}</p>}
        <button className="primary">Save</button>
      </form>
    </Sheet>
  )
}
