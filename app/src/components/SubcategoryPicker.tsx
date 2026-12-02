import { useState } from 'react'
import type { Subcategory } from '../lib/subcategories'

type Props = {
  /** The subcategories that can be chosen for the category (plus an archived one the row already has). */
  choices: Subcategory[]
  /** The chosen subcategory's id, or '' for none. */
  value: string
  onChange: (id: string) => void
  /** Makes a subcategory in the category (or finds the one with that name) and returns it. Only given to parents. */
  onCreate?: (name: string) => Promise<Subcategory>
  id: string
}

/** One subcategory per row, optional: tap one to choose it, tap None to clear it, or (parents) make a new one on the spot. Nothing shows when there is nothing to choose and nobody can make one. */
export default function SubcategoryPicker({ choices, value, onChange, onCreate, id }: Props) {
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  if (!choices.length && !onCreate) return null

  async function add() {
    if (!onCreate) return
    setErr(''); setBusy(true)
    try { const x = await onCreate(name); onChange(x.id); setName(''); setAdding(false) }
    catch (e) { setErr(e instanceof Error ? e.message : 'Could not make that subcategory.') }
    finally { setBusy(false) }
  }
  const newButton = onCreate && !adding && <button type="button" className="chip" onClick={() => setAdding(true)}>＋ New subcategory</button>

  return (
    <div className="subpicker">
      <div className="muted small" id={id}>Subcategory (optional)</div>
      {choices.length > 0 ? (
        <div className="chips" role="radiogroup" aria-labelledby={id}>
          <button type="button" role="radio" aria-checked={value === ''} className={`chip ${value === '' ? 'on' : ''}`} onClick={() => onChange('')}>None</button>
          {choices.map(x => <button type="button" role="radio" aria-checked={value === x.id} key={x.id} className={`chip ${value === x.id ? 'on' : ''}`} onClick={() => onChange(x.id)}>{value === x.id ? '✓ ' : ''}{x.name}{x.archived ? ' (archived)' : ''}</button>)}
          {newButton}
        </div>
      ) : <div className="chips">{newButton}</div>}
      {adding && (
        <div className="btn-row">
          <input autoFocus maxLength={40} placeholder="e.g. Electricity" aria-label="New subcategory name" value={name} onChange={e => setName(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void add() } if (e.key === 'Escape') { e.stopPropagation(); setAdding(false) } }} />
          <button type="button" disabled={busy || !name.trim()} onClick={() => void add()} style={{ flex: '0 0 auto' }}>Add</button>
        </div>
      )}
      {err && <p className="error small" role="alert">{err}</p>}
    </div>
  )
}
