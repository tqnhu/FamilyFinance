import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import type { Category } from './types'

export type Subcategory = { id: string; category_id: string; name: string; budget_cents: number; archived: boolean }

/** The family's subcategories (archived ones too: history may still point to them). */
export function useSubcategories() {
  const [subs, setSubs] = useState<Subcategory[]>([])
  const [loading, setLoading] = useState(true)
  const reload = useCallback(async () => {
    const { data } = await supabase.from('subcategories').select('id, category_id, name, budget_cents, archived').order('name')
    setSubs((data ?? []) as Subcategory[]); setLoading(false)
  }, [])
  useEffect(() => { void reload() }, [reload])
  return { subs, loading, reload }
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
