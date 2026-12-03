import { euroTidy } from '../lib/money'
import type { Slice } from '../lib/breakdown'

/** One bar per category for a month, with the monthly budget as a tick. Each row is a button that selects its category. */
export default function SliceBars({ slices, budgetOf, onPick, activeId }: { slices: Slice[]; budgetOf: (s: Slice) => number; onPick: (id: string) => void; activeId?: string }) {
  const max = Math.max(...slices.flatMap(s => [s.cents, budgetOf(s)]), 1)
  const anyBudget = slices.some(s => budgetOf(s) > 0)
  return (
    <div className="sbars" role="group" aria-label="Spending by category">
      {slices.map(s => {
        const b = budgetOf(s)
        return (
          <button key={s.id} type="button" className={`sbar-row ${activeId === s.id ? 'on' : activeId ? 'dim' : ''}`} aria-pressed={activeId === s.id}
            aria-label={`${s.name}: ${euroTidy(s.cents)}${b ? `, budget ${euroTidy(b)}` : ''}`} onClick={() => onPick(s.id)}>
            <span className="sbar-name">{s.emoji && `${s.emoji} `}{s.name}</span>
            <span className="sbar-track" aria-hidden="true">
              <i className="sbar-fill" style={{ width: `${(s.cents / max) * 100}%`, background: s.color }} />
              {b > 0 && <i className="sbar-tick" style={{ left: `${(b / max) * 100}%` }} />}
            </span>
            <span className="sbar-val">{euroTidy(s.cents)}</span>
          </button>
        )
      })}
      {anyBudget && <p className="muted small sbar-note">The dark tick on a bar is its monthly budget.</p>}
    </div>
  )
}
