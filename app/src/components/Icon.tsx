const PATHS = {
  home: 'M3 11l9-8 9 8M5 10v10h14V10',
  jar: 'M8 3h8M7 7h10l1 3v9a2 2 0 01-2 2H8a2 2 0 01-2-2v-9z',
  goal: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 8a4 4 0 100 8 4 4 0 000-8z',
  review: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  plan: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM21 21l-5-5',
  user: 'M12 4a4 4 0 100 8 4 4 0 000-8zM4 21c1-4 4-6 8-6s7 2 8 6',
  sliders: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5a2 2 0 100 4 2 2 0 000-4zM8 15a2 2 0 100 4 2 2 0 000-4z',
  signout: 'M9 4H5v16h4M16 8l4 4-4 4M20 12H9',
  check: 'M12 3a9 9 0 100 18 9 9 0 000-18zM8 12.5l3 3 5-6',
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
