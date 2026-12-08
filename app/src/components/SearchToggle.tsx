import { useEffect, useRef, useState } from 'react'

/**
 * An always-visible search box. The text is sent to `onQuery` after a short pause in typing (or at once on Enter).
 * The ✕ shows only while there is text, and clears it (Escape does the same). `initial` starts the box with a text in it.
 */
export default function SearchToggle({ onQuery, label = 'Search', initial = '', placeholder = 'Search' }: { onQuery: (q: string) => void; label?: string; initial?: string; placeholder?: string }) {
  const [text, setText] = useState(initial)
  const input = useRef<HTMLInputElement>(null)
  const sent = useRef(initial)

  useEffect(() => {
    if (text === sent.current) return
    const t = setTimeout(() => { sent.current = text; onQuery(text) }, 400)
    return () => clearTimeout(t)
  }, [text, onQuery])

  const clear = () => { setText(''); if (sent.current !== '') { sent.current = ''; onQuery('') } input.current?.focus() }

  return (
    <div className="searchbox" role="search">
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="muted"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
      <input ref={input} type="search" aria-label={label} placeholder={placeholder} value={text} autoComplete="off"
        onChange={e => setText(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); sent.current = text; onQuery(text) } else if (e.key === 'Escape') clear() }} />
      {text !== '' && <button type="button" className="link" aria-label="Clear search" onClick={clear}>✕</button>}
    </div>
  )
}
