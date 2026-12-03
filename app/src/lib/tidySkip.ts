import { normalizeText } from './classify'

/**
 * "Skip this shop for good" in Tidy up Other. The shop is remembered on this device (the browser's own storage), by its description
 * without digits and bank words, so "LIDL 1042" and "Lidl 2251" are the same shop. Nothing is saved in the database.
 */
export const skipKey = (note: string): string => normalizeText(note).replace(/[0-9]+/g, ' ').replace(/\s+/g, ' ').trim()

const storeKey = (familyId: string) => `ff-tidy-skip:${familyId}`

export function readSkipped(familyId: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(storeKey(familyId)) ?? '[]')
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 500) : []
  } catch { return [] }
}

export function writeSkipped(familyId: string, keys: string[]): void {
  try { localStorage.setItem(storeKey(familyId), JSON.stringify([...new Set(keys)].slice(0, 500))) } catch { /* storage blocked: the skip only lasts until the page is closed */ }
}
