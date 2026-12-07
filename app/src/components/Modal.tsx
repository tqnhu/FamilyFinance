import { createElement, useEffect, useRef, useId, type ReactNode, type FormEventHandler } from 'react'

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'

const open: object[] = [] // open dialogs, newest last: only the top one reacts to the keyboard

/**
 * The one dialog shell: a labelled, modal bottom sheet. Moves focus in (to the first
 * field or button, or to `[data-autofocus]` when present), keeps Tab inside, closes on
 * Escape or a tap on the backdrop, and gives focus back to what opened it.
 */
export default function Modal({ title, onClose, children, as = 'div', onSubmit }: {
  title: string; onClose: () => void; children: ReactNode; as?: 'div' | 'form'; onSubmit?: FormEventHandler<HTMLFormElement>
}) {
  const ref = useRef<HTMLDivElement & HTMLFormElement>(null)
  const titleId = useId()
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    const box = ref.current
    const me = {}
    open.push(me)
    if (box && !box.contains(document.activeElement)) {
      const first = box.querySelector<HTMLElement>('[data-autofocus]') ?? box.querySelector<HTMLElement>(FOCUSABLE)
      first?.focus()
    }
    function onKey(e: KeyboardEvent) {
      if (open[open.length - 1] !== me) return
      if (e.key === 'Escape') { e.stopPropagation(); closeRef.current(); return }
      if (e.key !== 'Tab' || !box) return
      const items = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(x => x.offsetParent !== null || x === document.activeElement)
      if (!items.length) return
      const first = items[0], last = items[items.length - 1]
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => { open.splice(open.indexOf(me), 1); document.removeEventListener('keydown', onKey); opener?.focus?.() }
  }, [])

  return (
    <div className="modal" onClick={onClose}>
      {createElement(as, { ref, className: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, onClick: (e: { stopPropagation: () => void }) => e.stopPropagation(), ...(as === 'form' ? { onSubmit } : {}) },
        <h2 id={titleId}>{title}</h2>, children)}
    </div>
  )
}
