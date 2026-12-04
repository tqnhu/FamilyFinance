const PATHS = {
  home: 'M3 11l9-8 9 8M5 10v10h14V10',
  jar: 'M8 3h8M7 7h10l1 3v9a2 2 0 01-2 2H8a2 2 0 01-2-2v-9z',
  goal: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 8a4 4 0 100 8 4 4 0 000-8z',
  review: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  plan: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM21 21l-5-5',
  leaf: 'M5 19C5 9 11 4 20 4c0 10-6 15-12 15-1 0-3 0-3 0zM5 19l8-8',
}

/** Line icons drawn in the text colour. Decorative: the words beside them carry the meaning. */
export default function Icon({ name, size = 22 }: { name: keyof typeof PATHS; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}
