import Icon from './Icon'
import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { euro, parseEuro } from '../lib/money'
import { JARS, zero, type JarData } from '../lib/jars'
import type { Jar, Member } from '../lib/types'
import Sheet from './Sheet'
import ChildView from './ChildView'
import { useWide } from '../lib/media'
import { useConfirm } from './Confirm'

const KID_COLOURS = ['#8a4b7a', '#a9661b', '#2f5d3a', '#3b6e8f', '#a33a2a']

export default function ParentView({ data, onChange }: { data: JarData; onChange: () => void }) {
  const { notify } = useConfirm()
  const [open, setOpen] = useState<string | null>(data.kids[0]?.user_id ?? null)
  const [sheet, setSheet] = useState<{ kind: 'money' | 'allowance'; kid: Member } | null>(null)
  const [declining, setDeclining] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const wide = useWide(900)
  const [sel, setSel] = useState<string>(data.kids.length > 1 ? 'all' : data.kids[0]?.user_id ?? 'all')
  const pending = data.requests.filter(r => r.status === 'pending')
  const nameOf = (id: string) => data.kids.find(k => k.user_id === id)?.display_name ?? '?'

  if (!data.kids.length) {
    return <section className="card"><h2>No kids yet</h2><p className="muted">Share the kid code from the Budgets page. When a child joins, their jars appear here.</p></section>
  }

  async function decide(id: string, approve: boolean, note = '') {
    const { error } = await supabase.rpc('decide_purchase', { req: id, approve, in_note: note })
    if (error) await notify(`Could not save your answer. ${error.message}`, approve ? 'Not approved' : 'Not declined')
    setDeclining(null)
    onChange()
  }

  const waiting = (
      pending.length > 0 && (
        <section className="card attention">
          <h2>⏳ Waiting for you ({pending.length})</h2>
          {pending.map(r => (
            <div key={r.id} className="item">
              <div><strong>{nameOf(r.child_id)}</strong> wants <strong>{r.item}</strong> · {euro(r.amount_cents)}</div>
              <div className="muted small">from {r.jar === 'give' ? '🎁 Give' : '🛍️ Spend'} jar · has {euro((data.balances[r.child_id] ?? zero)[r.jar])}</div>
              <div className="btn-row">
                <button className="primary" onClick={() => decide(r.id, true)}>Approve</button>
                <button onClick={() => setDeclining(r.id)}>Decline</button>
              </div>
            </div>
          ))}
        </section>
      )
  )

  const sheets = (
    <>
      {declining && (
        <Sheet title="Decline this request?" onClose={() => { setDeclining(null); setReason('') }}>
          <label>Reason for your child (optional)<input value={reason} onChange={e => setReason(e.target.value)} /></label>
          <button className="primary" onClick={() => { void decide(declining, false, reason); setReason('') }}>Decline request</button>
        </Sheet>
      )}
      {sheet?.kind === 'money' && <MoneySheet kid={sheet.kid} onClose={() => setSheet(null)} onDone={() => { setSheet(null); onChange() }} />}
      {sheet?.kind === 'allowance' && <AllowanceSheet kid={sheet.kid} data={data} onClose={() => setSheet(null)} onDone={() => { setSheet(null); onChange() }} />}
    </>
  )

  if (wide) {
    const chosen = data.kids.find(k => k.user_id === sel)
    const total = (id: string) => { const b = data.balances[id] ?? zero; return b.spend + b.save + b.give }
    const waitingFor = (id: string) => pending.filter(r => r.child_id === id).length
    const allKids = data.kids.reduce((n, k) => n + total(k.user_id), 0)
    const dayOf = (iso: string, o: Intl.DateTimeFormatOptions) => new Date(iso + 'T12:00:00').toLocaleDateString('en-IE', o)
    const paydays = Object.entries(data.kids.reduce<Record<string, { names: string[]; cents: number }>>((m, k) => {
      const a = data.allowances[k.user_id]
      if (a && a.weekly_cents > 0) { const g = (m[a.next_pay_on] ??= { names: [], cents: 0 }); g.names.push(k.display_name); g.cents += a.weekly_cents }
      return m
    }, {})).sort(([a], [b]) => (a < b ? -1 : 1))
    return (
      <div className="jars-wide">
        <p className="muted small jars-sub">{data.kids.length} {data.kids.length === 1 ? 'kid' : 'kids'} · {euro(allKids)} in {data.kids.length === 1 ? 'their' : 'their'} jars{pending.length > 0 ? ` · ${pending.length} ${pending.length === 1 ? 'request' : 'requests'} waiting` : ''}</p>
        <nav className="kid-rail" role="tablist" aria-label="Kids" aria-orientation="vertical">
          <div className="lab">Kids</div>
          {data.kids.length > 1 && <button role="tab" aria-selected={sel === 'all'} className={sel === 'all' ? 'on' : ''} onClick={() => setSel('all')}>All kids</button>}
          {data.kids.map((k, i) => (
            <button key={k.user_id} role="tab" aria-selected={sel === k.user_id} className={`kid-tab ${sel === k.user_id ? 'on' : ''}`} onClick={() => setSel(k.user_id)}>
              <span className="kid-av" style={{ background: KID_COLOURS[i % KID_COLOURS.length] }} aria-hidden="true">{k.display_name.charAt(0).toUpperCase()}</span>
              <span className="grow">{k.display_name}<span className="muted small kid-sum">{euro(total(k.user_id))}</span></span>
              {waitingFor(k.user_id) > 0 && <span className="badge-dot inline" aria-label={`${waitingFor(k.user_id)} waiting`}>{waitingFor(k.user_id)}</span>}
            </button>
          ))}
        </nav>
        <div className="jars-main" role="tabpanel">
          {chosen ? (
            <>
              <div className="row kid-title"><div><h2>{chosen.display_name}</h2><span className="muted small">{euro(total(chosen.user_id))} in their jars</span></div>
                <div className="btn-row"><button className="primary" onClick={() => setSheet({ kind: 'money', kid: chosen })}>Add or remove money</button><button onClick={() => setSheet({ kind: 'allowance', kid: chosen })}>Allowance</button></div></div>
              <ChildView childId={chosen.user_id} data={data} onChange={onChange} asParent />
            </>
          ) : data.kids.map((k, i) => {
            const b = data.balances[k.user_id] ?? zero, t = total(k.user_id) || 1, n = waitingFor(k.user_id)
            return (
              <section key={k.user_id} className={`card kid-card ${n ? 'attention' : ''}`}>
                <div className="row"><span className="kid-who"><span className="kid-av" style={{ background: KID_COLOURS[i % KID_COLOURS.length] }} aria-hidden="true">{k.display_name.charAt(0).toUpperCase()}</span><strong>{k.display_name}</strong></span><span className="kid-total">{euro(total(k.user_id))}</span></div>
                <div className="kid-bar" aria-hidden="true"><i style={{ width: `${b.spend / t * 100}%`, background: '#a9661b' }} /><i style={{ width: `${b.save / t * 100}%`, background: 'var(--brand)' }} /><i style={{ width: `${b.give / t * 100}%`, background: '#8a4b7a' }} /></div>
                <div className="row muted small kid-leg"><span><i className="sw" style={{ background: '#a9661b' }} />Spend {euro(b.spend)}</span><span><i className="sw" style={{ background: 'var(--brand)' }} />Save {euro(b.save)}</span><span><i className="sw" style={{ background: '#8a4b7a' }} />Give {euro(b.give)}</span></div>
                <div className="row"><span className={n ? 'small' : 'small muted'} style={{ fontWeight: n ? 700 : 400, color: n ? 'var(--warn)' : undefined }}>{n ? `${n} ${n === 1 ? 'request' : 'requests'} waiting` : data.allowances[k.user_id]?.weekly_cents > 0 ? `${euro(data.allowances[k.user_id].weekly_cents)} a week · payday ${dayOf(data.allowances[k.user_id].next_pay_on, { weekday: 'short' })}` : ''}</span><span className="btn-row"><button onClick={() => setSheet({ kind: 'money', kid: k })}>Add money</button><button className="primary" onClick={() => setSel(k.user_id)}>Open</button></span></div>
              </section>
            )
          })}
        </div>
        <aside className="jars-side">{waiting}
          {paydays.length > 0 && (
            <section className="card">
              <h2>Paydays</h2>
              {paydays.map(([d, g]) => <div key={d} className="row small payday"><span>{dayOf(d, { weekday: 'short', day: 'numeric', month: 'short' })}</span><span className="muted">{g.names.join(', ')} · {euro(g.cents)}</span></div>)}
            </section>
          )}
        </aside>
        {sheets}
      </div>
    )
  }

  return (
    <>
      {!wide && waiting}

      {data.kids.map(k => {
        const b = data.balances[k.user_id] ?? zero
        const isOpen = open === k.user_id
        return (
          <section key={k.user_id} className="card">
            <button className="kid-head" onClick={() => setOpen(isOpen ? null : k.user_id)}>
              <strong>{k.display_name}</strong>
              <span className="muted">{euro(b.spend + b.save + b.give)} {isOpen ? '▲' : '▼'}</span>
            </button>
            {isOpen && (
              <>
                <div className="btn-row">
                  <button onClick={() => setSheet({ kind: 'money', kid: k })}>＋ Add / remove money</button>
                  <button onClick={() => setSheet({ kind: 'allowance', kid: k })}><Icon name="sliders" size={18} /> Allowance</button>
                </div>
                <ChildView childId={k.user_id} data={data} onChange={onChange} asParent />
              </>
            )}
          </section>
        )
      })}

      {sheets}
    </>
  )
}

function MoneySheet({ kid, onClose, onDone }: { kid: Member; onClose: () => void; onDone: () => void }) {
  const [jar, setJar] = useState<Jar>('spend')
  const [sign, setSign] = useState<1 | -1>(1)
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [err, setErr] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    const cents = parseEuro(amount)
    if (!cents) return setErr('Enter an amount greater than 0.')
    const { error } = await supabase.rpc('add_money', { child: kid.user_id, in_jar: jar, cents: cents * sign, in_note: note })
    if (error) setErr(error.message); else onDone()
  }
  return (
    <Sheet title={`${kid.display_name}: add or remove money`} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="chips">
          <button type="button" className={`chip ${sign === 1 ? 'on' : ''}`} onClick={() => setSign(1)}>＋ Add</button>
          <button type="button" className={`chip ${sign === -1 ? 'on' : ''}`} onClick={() => setSign(-1)}>－ Remove</button>
        </div>
        <div className="chips">
          {JARS.map(j => <button type="button" key={j.id} className={`chip ${jar === j.id ? 'on' : ''}`} onClick={() => setJar(j.id)}>{j.emoji} {j.label}</button>)}
        </div>
        <label>Amount (€)<input autoFocus inputMode="decimal" placeholder="0.00" value={amount} onChange={e => setAmount(e.target.value)} /></label>
        <label>Note (optional)<input maxLength={80} placeholder="e.g. birthday money" value={note} onChange={e => setNote(e.target.value)} /></label>
        {err && <p className="error">{err}</p>}
        <button className="primary">Save</button>
      </form>
    </Sheet>
  )
}

function AllowanceSheet({ kid, data, onClose, onDone }: { kid: Member; data: JarData; onClose: () => void; onDone: () => void }) {
  const a = data.allowances[kid.user_id]
  const [weekly, setWeekly] = useState(a ? (a.weekly_cents / 100).toString() : '0')
  const [sp, setSp] = useState(String(a?.spend_pct ?? 50))
  const [sv, setSv] = useState(String(a?.save_pct ?? 40))
  const [gv, setGv] = useState(String(a?.give_pct ?? 10))
  const [match, setMatch] = useState(String(a?.match_pct ?? 0))
  const [err, setErr] = useState('')
  const total = Number(sp) + Number(sv) + Number(gv)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const w = Number(weekly.replace(',', '.'))
    if (!Number.isFinite(w) || w < 0 || w > 1000) return setErr('Weekly amount must be between €0 and €1000.')
    if (total !== 100) return setErr('The three percentages must add up to 100.')
    const { error } = await supabase.rpc('set_allowance', {
      child: kid.user_id, weekly_cents: Math.round(w * 100),
      spend_pct: Number(sp), save_pct: Number(sv), give_pct: Number(gv), match_pct: Number(match),
    })
    if (error) setErr(error.message); else onDone()
  }
  const pct = (v: string, set: (s: string) => void) => <input className="amt" inputMode="numeric" value={v} onChange={e => set(e.target.value.replace(/\D/g, ''))} />
  return (
    <Sheet title={`${kid.display_name}: allowance`} onClose={onClose}>
      <form onSubmit={submit}>
        <label>Weekly allowance (€)<input inputMode="decimal" value={weekly} onChange={e => setWeekly(e.target.value)} /></label>
        <p className="muted small">Split each payment (must total 100%):</p>
        <label className="row">🛍️ Spend % {pct(sp, setSp)}</label>
        <label className="row">🐷 Save % {pct(sv, setSv)}</label>
        <label className="row">🎁 Give % {pct(gv, setGv)}</label>
        <p className={total === 100 ? 'muted small' : 'error small'}>Total: {total}%</p>
        <label className="row">Match savings % {pct(match, setMatch)}</label>
        <p className="muted small">When {kid.display_name} moves money into Save, you add this % extra (0 = no match).{a ? ` Next payday: ${a.next_pay_on}.` : ' First payday: in 7 days.'}</p>
        {err && <p className="error">{err}</p>}
        <button className="primary">Save</button>
      </form>
    </Sheet>
  )
}
