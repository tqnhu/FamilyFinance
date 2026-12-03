import { useEffect, useState } from 'react'

/** The width from which Home, Plan and Review use the wide layouts (the same line as the CSS). Phones and narrow windows keep the single column. */
export const WIDE_PX = 900

/** True while the window is at least `px` wide; updates when the window is resized. */
export function useWide(px = WIDE_PX): boolean {
  const query = `(min-width: ${px}px)`
  const get = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches
  const [wide, setWide] = useState(get)
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia(query), on = () => setWide(mq.matches)
    on(); mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [query])
  return wide
}
