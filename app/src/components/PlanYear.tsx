import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { euro, euroWhole, monthStart } from '../lib/money'
import type { Bill } from '../lib/bills'
import { heaviest, planYear } from '../lib/yearPlan'

/** Plan, Year tab (wide screens): the next twelve months of what the plan expects, with the months the yearly bills land in. */
export default function PlanYear({ bills }: { bills: Bill[] }) {
  const [everyday, setEveryday] = useState<number | null>(null)
  const [fees, setFees] = useState(0)
  const [failed, setFailed] = useState('')
  const start = useMemo(() => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), 1) }, [])

  useEffect(() => {
    void (async () => {
      const back = new Date(start.getFullYear() - 1, start.getMonth(), 1)
      const [c, f] = await Promise.all([
        supabase.from('categories').select('budget_cents, archived'),
        supabase.from('expenses').select('amount_cents').eq('annual_fee', true).gte('spent_on', monthStart(back)).lt('spent_on', monthStart(start)),
      ])
      if (c.error || f.error) return setFailed((c.error ?? f.error)!.message)
      setEveryday((c.data ?? []).filter(x => !x.archived).reduce((s, x) => s + x.budget_cents, 0))
      setFees((f.data ?? []).reduce((s, x) => s + x.amount_cents, 0))
    })()
  }, [start])

  const months = useMemo(() => planYear(bills, everyday ?? 0, start), [bills, everyday, start])
  if (failed) return <p className="error" role="alert">Could not load the year: {failed}</p>
  if (everyday === null) return <p className="muted center-text">Loading…</p>

  const billsTotal = months.reduce((s, m) => s + m.billsCents, 0)
  const everydayTotal = everyday * 12
  const grand = everydayTotal + billsTotal + fees
  const top = Math.max(...months.map(m => m.everydayCents + m.billsCents), 1)
  const average = Math.round((everydayTotal + billsTotal) / 12)
  const worst = heaviest(months)
  const range = `${months[0].label} ${start.getFullYear()} to ${months[11].label} ${start.getFullYear() + (start.getMonth() === 0 ? 0 : 1)}`
  const H = 200

  return (
    <>
      <section className="card">
        <div className="py-head">
          <h2>What the plan expects, {range}</h2>
          <span className="py-legend"><i className="py-day" /> Everyday budgets <i className="py-bill" /> Yearly bills when due</span>
        </div>
        {everyday + billsTotal === 0
          ? <p className="muted">Nothing is planned yet. Set budgets and add bills first.</p>
          : (
            <>
              <div className="py-chart" style={{ height: H }}>
                <div className="py-line" style={{ bottom: Math.round(average / top * (H - 22)) }} aria-hidden />
                {months.map(m => (
                  <div key={m.key} className="py-col" role="img" aria-label={`${m.label}: ${euroWhole(m.everydayCents + m.billsCents)}${m.billsCents ? `, including ${euroWhole(m.billsCents)} of yearly bills: ${m.items.map(i => i.name).join(', ')}` : ''}`}>
                    <span className="py-total">{euroWhole(m.everydayCents + m.billsCents)}</span>
                    <span className="py-bill" style={{ height: Math.round(m.billsCents / top * (H - 22)) }} />
                    <span className="py-day" style={{ height: Math.round(m.everydayCents / top * (H - 22)) }} />
                  </div>
                ))}
              </div>
              <div className="py-months" aria-hidden>{months.map(m => <span key={m.key}>{m.label}</span>)}</div>
              <p className="muted small">The dashed line is {euro(average)} a month, what it would be if the yearly bills were spread evenly.
                {worst && worst.billsCents > 0 && <> <strong>{new Date(worst.key + '-01T12:00:00').toLocaleDateString('en-IE', { month: 'long' })} is the heaviest month</strong>: {euroWhole(worst.everydayCents + worst.billsCents)}, of which {worst.items.map(i => `${i.name} ${euroWhole(i.cents)}`).join(', ')}.</>}</p>
            </>
          )}
      </section>
      <div className="tiles py-tiles">
        <div className="tile"><span className="muted small">Everyday budgets</span><b>{euroWhole(everydayTotal)}</b></div>
        <div className="tile"><span className="muted small">Yearly bills</span><b>{euroWhole(billsTotal)}</b></div>
        <div className="tile"><span className="muted small">Annual fees, as the last 12 months</span><b>{euroWhole(fees)}</b></div>
        <div className="tile py-sum"><span className="muted small">Expected for the year</span><b>{euroWhole(grand)}</b></div>
      </div>
    </>
  )
}
