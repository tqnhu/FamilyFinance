const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** "2026-12-13" as a friendly label: Today, Yesterday, "Sun, 13 Dec" this year, "13 Dec 2025" otherwise. Anything that is not a date comes back unchanged. */
export function friendlyDate(iso: string, now = new Date()): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  if (!m) return iso
  const d = new Date(+m[1], +m[2] - 1, +m[3])
  if (d.getFullYear() !== +m[1] || d.getMonth() !== +m[2] - 1 || d.getDate() !== +m[3]) return iso
  const key = `${m[1]}-${m[2]}-${m[3]}`
  if (key === isoOf(now)) return 'Today'
  const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  if (key === isoOf(y)) return 'Yesterday'
  const t = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  if (key === isoOf(t)) return 'Tomorrow'
  const base = `${d.getDate()} ${MONTHS[d.getMonth()]}`
  return d.getFullYear() === now.getFullYear() ? `${DAYS[d.getDay()]}, ${base}` : `${base} ${d.getFullYear()}`
}
