const fmt = new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' })
export const euro = (cents: number) => fmt.format(cents / 100)

/**
 * "12.5", "12,50", "1.234,50", "1,234.50", "1.000.000" -> cents. Returns null when invalid, not positive,
 * or ambiguous: "1,000" / "1.000" could be one thousand or one euro, so the person has to say which
 * ("1000" or "1.00"). Only digits, dots and commas are accepted (no "1e3", "0x10", signs or spaces inside).
 */
export function parseEuro(input: string): number | null {
  const s = input.trim()
  if (!/^[0-9.,]+$/.test(s) || !/[0-9]/.test(s)) return null
  const last = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','))
  let whole = s, frac = ''
  if (last >= 0) {
    const sep = s[last]
    const other = sep === '.' ? ',' : '.'
    const before = s.slice(0, last), after = s.slice(last + 1)
    const count = s.split(sep).length - 1
    const groups = (t: string, g: string) => new RegExp(`^[0-9]{1,3}(\\${g}[0-9]{3})+$`).test(t)
    if (s.includes(other)) {
      // both kinds: the last one is the decimal mark, the other one groups thousands
      if (before.includes(sep) || !groups(before, other) || !/^[0-9]{1,2}$/.test(after)) return null
      whole = before.split(other).join(''); frac = after
    } else if (count > 1) {
      if (!groups(s, sep)) return null // "1.000.000" is a million; "1.2.3" is nothing
      whole = s.split(sep).join('')
    } else if (!/^[0-9]*$/.test(before)) {
      return null
    } else if (after.length === 3 && before !== '0' && before !== '') {
      return null // "1,000" or "12.345": one thousand or one euro? Ask instead of guessing
    } else {
      whole = before; frac = after
    }
  }
  const n = Number(`${whole || '0'}.${frac || '0'}`)
  if (!Number.isFinite(n) || n <= 0) return null
  return Math.round(n * 100)
}

/** Why an amount was refused, when "1,000" / "1.000" is the reason. Otherwise null (use the generic message). */
export function ambiguousAmountHint(input: string): string | null {
  const m = /^\s*(\d{1,3})[.,]\d{3}\s*$/.exec(input)
  return m && parseEuro(input) === null ? `Is that ${euro(Number(input.replace(/\D/g, '')) * 100)} or ${euro(Number(m[1]) * 100)}? Type ${input.replace(/\D/g, '')} or ${m[1]}.00.` : null
}

export const monthStart = (d = new Date()) =>
  new Date(d.getFullYear(), d.getMonth(), 1).toLocaleDateString('sv')
export const nextMonthStart = (d = new Date()) =>
  new Date(d.getFullYear(), d.getMonth() + 1, 1).toLocaleDateString('sv')
export const today = () => new Date().toLocaleDateString('sv')

const whole = new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })
/** Whole euros, for overviews where cents are noise. */
export const euroWhole = (cents: number) => whole.format(cents / 100)

/** Whole euros when the cents are zero or the amount is 100 euro or more: €720 and €80 in a list, but €4.50 for a coffee. */
export const euroTidy = (cents: number) => (Math.abs(cents) >= 10000 || cents % 100 === 0 ? euroWhole(cents) : euro(cents))
