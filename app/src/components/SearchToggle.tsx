import { useEffect, useRef, useState } from 'react'

/**
 * A magnifier button that grows into a search box. The text is sent to `onQuery` after a short pause in typing (or at once on Enter).
 * Closing the box (✕ or Escape) clears the search. `initial` opens the box with a text already in it.
 */
export default function SearchToggle({ onQuery, label = 'Search notes or amounts', initial = '' }: { onQuery: (q: string) => void; label?: string; initial?: string }) {
  const [open, setOpen] = useState(initial !== '')
  const [text, setText] = useState(initial)
  const input = useRef<HTMLInputElement>(null)
  const sent = useRef(initial)

  useEffect(() => { if (open) input.current?.focus() }, [open])
  useEffect(() => {
    if (text === sent.current) return
    const t = setTimeout(() => { sent.current = text; onQuery(text) }, 400)
    return () => clearTimeout(t)
  }, [text, onQuery])

  const close = () => { setOpen(false); setText(''); if (sent.current !== '') { sent.current = ''; onQuery('') } }

  if (!open) return <button type="button" className="searchbtn" aria-label="Search" title="Search" onClick={() => setOpen(true)}>⌕</button>
  return (
    <div className="searchbox" role="search">
      <span aria-hidden className="muted">⌕</span>
      <input ref={input} type="search" aria-label={label} placeholder={label} value={text} autoComplete="off"
        onChange={e => setText(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); sent.current = text; onQuery(text) } else if (e.key === 'Escape') close() }} />
      <button type="button" className="link" aria-label="Close search" onClick={close}>✕</button>
    </div>
  )
}
