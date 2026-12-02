import { supabase } from './supabase'
import { addTagToMany, removeTagFromMany } from './expenseTags'
import { chunk } from './expense'

const REQUEST_SIZE = 100 // ids per request: each one is written into the URL

/** One kind of change for many expenses: the fields to set, who gets it, and a tag to add or take off. */
export type Batch = { patch: Record<string, unknown>; ids: string[]; addTag?: string; removeTag?: string }

/** Runs the batches a request at a time. Says which expenses were changed, and what went wrong if something did. */
export async function runBatches(batches: Batch[], expected: number): Promise<{ changed: Set<string>; problem: string }> {
  const changed = new Set<string>()
  for (const b of batches) for (const part of chunk(b.ids, REQUEST_SIZE)) {
    const { data, error: e } = await supabase.from('expenses').update(b.patch).in('id', part).select('id')
    if (e) return { changed, problem: `Changed ${changed.size} of ${expected} before an error: ${e.message}` }
    for (const r of data ?? []) changed.add(r.id as string)
    const ids = (data ?? []).map(r => r.id as string)
    if (ids.length && (b.addTag || b.removeTag)) {
      const t = b.addTag ? await addTagToMany(ids, b.addTag) : await removeTagFromMany(ids, b.removeTag)
      if (t.error) return { changed, problem: `Changed ${changed.size} of ${expected}, but a tag could not be saved: ${t.error}` }
    }
  }
  return { changed, problem: '' }
}
