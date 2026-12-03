import { pieLayout, type PieInput } from '../lib/pie'

/** Shares as a pie. Every slice has a leader line with its name and share, so it reads without a legend. */
export default function PieChart({ slices, label, onPick, activeId }: { slices: PieInput[]; label: string; onPick?: (id: string) => void; activeId?: string }) {
  const p = pieLayout(slices)
  return (
    <svg className="pie" viewBox={`0 0 ${p.width} ${p.height}`} role={onPick ? 'group' : 'img'} aria-label={label}>
      {p.slices.map(s => onPick
        ? <path key={s.id} d={s.d} fill={s.color} className={`pie-slice pick ${activeId === s.id ? 'on' : activeId ? 'dim' : ''}`} tabIndex={0} role="button" aria-pressed={activeId === s.id}
            aria-label={`${s.name} ${s.label.pct}`} onClick={() => onPick(s.id)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(s.id) } }} />
        : <path key={s.id} d={s.d} fill={s.color} className="pie-slice" />)}
      {p.slices.map(s => (
        <g key={s.id} className={activeId && activeId !== s.id ? 'dim' : undefined}>
          <polyline points={s.label.line} className="pie-lead" />
          <text x={s.label.x} y={s.label.y - 1} textAnchor={s.label.side === 'r' ? 'start' : 'end'} className="pie-name">{s.label.name}</text>
          <text x={s.label.x} y={s.label.y + 12} textAnchor={s.label.side === 'r' ? 'start' : 'end'} className="pie-pct">{s.label.pct}</text>
        </g>
      ))}
    </svg>
  )
}
