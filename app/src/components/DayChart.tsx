import { euro } from '../lib/money'

/** One bar for each day of a month; a day with spending can be picked (a second tap lets go). Shown on wide screens, on a category's page. */
export default function DayChart({ cents, month, picked, onPick }: { cents: number[]; month: Date; picked: number | null; onPick: (day: number | null) => void }) {
  const max = Math.max(...cents, 1)
  const name = (d: number) => new Date(month.getFullYear(), month.getMonth(), d).toLocaleDateString('en-IE', { weekday: 'short', day: 'numeric', month: 'short' })
  return (
    <div className="daychart">
      <div className="daybars" role="group" aria-label="Spending by day">
        {cents.map((c, i) => {
          const d = i + 1, h = c ? Math.max(4, Math.round((c / max) * 120)) : 0
          return c > 0
            ? <button key={d} type="button" className={`daybar ${picked === d ? 'on' : ''}`} aria-pressed={picked === d} aria-label={`${name(d)}: ${euro(c)}`} title={`${name(d)}: ${euro(c)}`} onClick={() => onPick(picked === d ? null : d)}><span style={{ height: h }} /></button>
            : <span key={d} className="daybar none" />
        })}
      </div>
      <div className="daylabels" aria-hidden>{cents.map((_, i) => <span key={i}>{[1, 7, 14, 21, 28].includes(i + 1) ? i + 1 : ''}</span>)}</div>
    </div>
  )
}
