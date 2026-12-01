import { useMemo, useState } from 'react'
import { today as todayIso } from '../lib/money'
import { dateProblem, describeShift, monthChoices, monthName, monthOfDate, moveToMonth, nextMonthKey, shortDate } from '../lib/moveMonth'
import Sheet from './Sheet'

/** Why the date is not simply the same day, in words (shorter month, or capped at today). */
function reason(from: string, to: string, key: string, today: string): string {
  const wanted = Number(from.slice(8, 10)), got = Number(to.slice(8, 10))
  if (to === today && monthOfDate(today) === key && `${key}-${String(wanted).padStart(2, '0')}` > today) return `Capped at today, ${shortDate(to)}`
  if (got !== wanted) return `${monthName(key).split(' ')[0]} has ${got} days, so the ${got}th`
  return ''
}

/** One expense: pick a month (the day is kept) and fine-tune the exact date. `onMove` receives the final date. */
export default function MoveMonthSheet({ from, title, busy, error, onMove, onClose }: {
  from: string
  title: string
  busy?: boolean
  error?: string
  onMove: (date: string) => void
  onClose: () => void
}) {
  const today = todayIso()
  const here = monthOfDate(from)
  const choices = useMemo(() => monthChoices(today), [today])
  const firstOther = choices.find(c => c.key !== here)?.key ?? here
  const [key, setKey] = useState(firstOther)
  const [date, setDate] = useState(() => moveToMonth(from, firstOther, today))
  const problem = dateProblem(date, key, today)
  const next = nextMonthKey(today)

  function pick(k: string) { setKey(k); setDate(moveToMonth(from, k, today)) }
  function typed(v: string) {
    setDate(v)
    if (v && /^\d{4}-\d{2}-\d{2}$/.test(v) && monthChoices(today).some(c => c.key === monthOfDate(v))) setKey(monthOfDate(v)) // a date in another month moves the month too
  }

  return (
    <Sheet title="Move to another month" onClose={onClose}>
      <p className="muted small">{title}, now {shortDate(from, true)}.</p>
      <div className="monthlist" role="radiogroup" aria-label="Month">
        <label className="monthrow off"><input type="radio" name="month" disabled aria-label={monthName(next)} /><span><b>{monthName(next)}</b><span className="muted small"> Not yet: a month that has not started</span></span></label>
        {choices.map(c => {
          const there = c.key === here
          const to = moveToMonth(from, c.key, today)
          const why = there ? 'Where it is now' : reason(from, to, c.key, today)
          return (
            <label key={c.key} className={`monthrow ${there ? 'off' : ''}`}>
              <input type="radio" name="month" disabled={there} checked={key === c.key} onChange={() => pick(c.key)} aria-label={c.label} />
              <span><b>{c.label}</b>{why && <span className="muted small"> {why}</span>}</span>
              <span className="small">{there ? '' : describeShift(from, to)}</span>
            </label>
          )
        })}
      </div>
      <label>Exact date<input type="date" value={date} min={`${key}-01`} max={todayIso()} onChange={e => typed(e.target.value)} /></label>
      <p className="muted small">Filled in with the day kept. Change it if you like: it has to be in {monthName(key).split(' ')[0]} and not in the future.</p>
      {problem
        ? <p className="error small" role="alert">{problem}</p>
        : <p className="status small" role="status">It will count in <strong>{monthName(key)}</strong>. Budgets and Review update straight away.</p>}
      {error && <p className="error small" role="alert">{error}</p>}
      <button type="button" className="primary" disabled={Boolean(problem) || busy || date === from} onClick={() => onMove(date)}>
        {busy ? 'Moving…' : `Move to ${problem ? 'the new date' : shortDate(date, true)}`}
      </button>
    </Sheet>
  )
}
