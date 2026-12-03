import type { Slice } from '../lib/breakdown'

/** One bar that shows every slice at once. With `onPick` each segment is a button that selects its category. */
export default function ShareBar({ slices, label, onPick, activeId }: { slices: Slice[]; label: string; onPick?: (id: string) => void; activeId?: string }) {
  return (
    <div className="bd-bar" role={onPick ? 'group' : 'img'} aria-label={label}>
      {slices.map(s => {
        const text = `${s.name} ${s.pct.toFixed(1)}%`
        const style = { flex: `${s.cents} 1 0%`, background: s.color }
        if (!onPick) return <div key={s.id} title={text} style={style} />
        return <button key={s.id} type="button" title={text} aria-label={text} aria-pressed={activeId === s.id} style={style}
          className={`bd-seg ${activeId === s.id ? 'on' : activeId ? 'dim' : ''}`} onClick={() => onPick(s.id)} />
      })}
    </div>
  )
}
