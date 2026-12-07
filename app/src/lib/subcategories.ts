import { useCallback, useEffect, useState, useRef } from 'react'
import { supabase } from './supabase'
import { useAuth } from '../auth'
import type { Category } from './types'

export type Subcategory = { id: string; category_id: string; name: string; budget_cents: number; archived: boolean }

/** The family's subcategories (archived ones too: history may still point to them). */
export function useSubcategories() {
  const { member } = useAuth()
  const [subs, setSubs] = useState<Subcategory[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const subsRef = useRef<Subcategory[]>([])
  const reload = useCallback(async () => {
    const { data, error } = await supabase.from('subcategories').select('id, category_id, name, budget_cents, archived').order('name')
    setLoading(false)
    if (error) { setError(error.message); return subsRef.current } // keep what we had: a failed load is not an empty list
    const list = (data ?? []) as Subcategory[]
    subsRef.current = list; setError(null); setSubs(list)
    return list
  }, [])
  useEffect(() => { void reload() }, [reload])

  /** Makes a subcategory (without a budget) in a category, or returns the one that already has that name (ignoring case and spaces). Parents only. */
  const create = useCallback(async (categoryId: string, raw: string): Promise<Subcategory> => {
    const name = raw.trim().replace(/\s+/g, ' ')
    if (!name) throw new Error('Type a name for the subcategory.')
    if (name.length > 40) throw new Error('A subcategory name can have at most 40 characters.')
    const same = (x: Subcategory) => x.category_id === categoryId && x.name.trim().toLowerCase() === name.toLowerCase()
    const known = subs.find(same)
    if (known) {
      if (known.archived) { const { error } = await supabase.from('subcategories').update({ archived: false }).eq('id', known.id); if (error) throw new Error(budgetProblem(error.message) ?? error.message) }
      await reload(); return { ...known, archived: false }
    }
    const { data, error } = await supabase.from('subcategories').insert({ family_id: member!.family_id, category_id: categoryId, name }).select('id, category_id, name, budget_cents, archived').single()
    if (error) {
      if (error.code === '23505') { const again = await reload(); const hit = again.find(same); if (hit) return hit } // someone else just made it
      throw new Error(error.message)
    }
    await reload()
    return data as Subcategory
  }, [subs, member, reload])

  return { subs, loading, error, reload, create }
}

/** The subcategories of a category that can still be chosen, in name order. */
export const activeSubs = (subs: Subcategory[], categoryId: string | null | undefined) =>
  categoryId ? subs.filter(s => s.category_id === categoryId && !s.archived) : []

/** What the subcategories of a category plan in total (archived ones plan nothing). */
export const plannedCents = (subs: Subcategory[], categoryId: string) =>
  subs.filter(s => s.category_id === categoryId && !s.archived).reduce((a, s) => a + s.budget_cents, 0)

/** Budget still free to give to a subcategory: the category's budget minus what the other subcategories plan. */
export const roomCents = (cat: Pick<Category, 'budget_cents'>, subs: Subcategory[], categoryId: string, exceptId?: string) =>
  cat.budget_cents - subs.filter(s => s.category_id === categoryId && !s.archived && s.id !== exceptId).reduce((a, s) => a + s.budget_cents, 0)

/** The words for a refused save, whether the app or the database refused it. */
export function budgetProblem(message: string | undefined, room?: number, catName = 'the category'): string | null {
  if (message === 'subcategory_budget_over') return room === undefined ? `That is more than is left to plan in ${catName}.` : `Too much: ${eur(Math.max(room, 0))} is left to plan in ${catName}. Use that or less, or raise the category's budget first.`
  if (message === 'category_budget_under') return `${catName} cannot have a budget below what its subcategories plan. Lower their budgets first.`
  return null
}
const eur = (c: number) => (c % 100 === 0 ? `€${c / 100}` : `€${(c / 100).toFixed(2)}`)
