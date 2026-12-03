import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { euroWhole } from '../lib/money'
import { monthKey, monthOffset, parseMonthKey, shiftMonth } from '../lib/category'
import type { SummaryRow } from '../lib/year'
import Sheet from './Sheet'

export type Period = { kind: 'month'; key: string } | { kind: 'year'; year: number }

const NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const periodLabel = (p: Period) => p.kind === 'year' ? `Whole year ${p.year}` : (() => { const d = parseMonthKey(p.key)!; return `${LONG[d.getMonth()]} ${d.getFullYear()}` })()

/** The period button: arrows to step, and one button that opens a grid of months (or the whole year, unless `monthsOnly`) with what was spent in each. Review uses it with the year, Home without. */
export default function PeriodPicker({ period, onChange, monthsOnly = false }: { period: Period; onChange: (p: Period) => void; monthsOnly?: boolean }) {
  const thisYear = new Date().getFullYear()
  const [open, setOpen] = useState(false)
  const initial = period.kind === 'year' ? period.year : parseMonthKey(period.key)!.getFullYear()
  const [year, setYear] = useState(initial)
  const [rows, setRows] = useState<SummaryRow[] | null>(null)

  useEffect(() => { // everyday spending of each month of the year shown in the sheet
    if (!open) return
    let alive = true
    setRows(null)
    void supabase.rpc('year_summary', { y: year }).then(r => { if (alive && !r.error) setRows((r.data ?? []) as SummaryRow[]) })
    return () => { alive = false }
  }, [open, year])

  const totals = Array.from({ length: 12 }, (_, i) => (rows ?? []).filter(r => r.month === i + 1 && !r.is_bill).reduce((s, r) => s + r.total_cents, 0))
  const yearTotal = totals.reduce((a, b) => a + b, 0)

  const prev = period.kind === 'year' ? { year: period.year - 1 } : { key: shiftMonth(period.key, -1) }
  const prevOk = period.kind === 'year' ? period.year > thisYear - 10 : monthOffset((prev as { key: string }).key) !== null
  const nextOk = period.kind === 'year' ? period.year < thisYear : monthOffset(period.key) !== 0
  const step = (d: -1 | 1) => onChange(period.kind === 'year' ? { kind: 'year', year: period.year + d } : { kind: 'month', key: shiftMonth(period.key, d) })
  const label = period.kind === 'year' ? String(period.year) : periodLabel(period)
  const noun = period.kind === 'year' ? 'year' : 'month'

  return (
    <>
      <div className="stepper">
        <button aria-label={`Previous ${noun}`} onClick={() => step(-1)} disabled={!prevOk}>‹</button>
        <button className="periodbtn" aria-haspopup="dialog" onClick={() => { setYear(initial); setOpen(true) }}><strong>{label}</strong> <span aria-hidden="true">▾</span></button>
        <button aria-label={`Next ${noun}`} onClick={() => step(1)} disabled={!nextOk}>›</button>
      </div>
      {open && (
        <Sheet title={monthsOnly ? 'Choose the month' : 'Choose the period'} onClose={() => setOpen(false)}>
          {!monthsOnly && <button type="button" className="periodyear" aria-pressed={period.kind === 'year' && period.year === year} onClick={() => { onChange({ kind: 'year', year }); setOpen(false) }}>
            <span>Whole year {year}</span><span>{rows ? euroWhole(yearTotal) : ''}</span>
          </button>}
          <div className="stepper">
            <button aria-label="Previous year in the picker" onClick={() => setYear(year - 1)} disabled={year <= thisYear - 10}>‹</button>
            <strong>{year}</strong>
            <button aria-label="Next year in the picker" onClick={() => setYear(year + 1)} disabled={year >= thisYear}>›</button>
          </div>
          <div className="periodgrid" role="group" aria-label="Month">
            {NAMES.map((n, i) => {
              const key = monthKey(new Date(year, i, 1))
              const ok = monthOffset(key) !== null
              const on = period.kind === 'month' && period.key === key
              return (
                <button key={n} type="button" aria-pressed={on} aria-label={`${LONG[i]} ${year}`} disabled={!ok} className={on ? 'on' : ''} onClick={() => { onChange({ kind: 'month', key }); setOpen(false) }}>
                  <b>{n}</b><span>{!ok ? (new Date(year, i, 1) > new Date() ? 'not yet' : '') : rows ? euroWhole(totals[i]) : ''}</span>
                </button>
              )
            })}
          </div>
          <p className="muted small">Totals are everyday spending. Months that have not started yet cannot be opened.</p>
        </Sheet>
      )}
    </>
  )
}
