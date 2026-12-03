import { supabase } from './supabase'
import type { Category } from './types'
import type { Subcategory } from './subcategories'

/** AI help for categories: asks the edge function `suggest-categories`, which only proposes. Nothing is saved from here. */
export type AiRow = { key: number; note: string; cents: number; date: string }
export type AiSuggestion = { key: number; categoryId: string; subcategoryId: string | null; confidence: 'high' | 'medium'; reason: string }
export type AiResult = { ok: true; found: Map<number, AiSuggestion>; left: number } | { ok: false; message: string }

const BATCH = 50
export const AI_MAX_ROWS = 200 // one press reads at most this many (4 requests)

/** What the edge function sent, kept only where it names a category (and subcategory) the family really has. "low" confidence is left for the person. */
export function usable(raw: unknown, rows: AiRow[], cats: Pick<Category, 'id' | 'archived'>[], subs: Pick<Subcategory, 'id' | 'category_id' | 'archived'>[], skipCategory?: string | null): Map<number, AiSuggestion> {
  const out = new Map<number, AiSuggestion>()
  const keys = new Set(rows.map(r => r.key))
  for (const s of Array.isArray(raw) ? raw as Record<string, unknown>[] : []) {
    if (!s || typeof s.i !== 'number' || !keys.has(s.i) || typeof s.category_id !== 'string') continue
    if (s.confidence !== 'high' && s.confidence !== 'medium') continue
    const cat = cats.find(c => c.id === s.category_id && !c.archived)
    if (!cat || cat.id === skipCategory) continue
    const sub = typeof s.subcategory_id === 'string' ? subs.find(x => x.id === s.subcategory_id && x.category_id === cat.id && !x.archived) : undefined
    out.set(s.i, { key: s.i, categoryId: cat.id, subcategoryId: sub?.id ?? null, confidence: s.confidence, reason: typeof s.reason === 'string' ? s.reason.slice(0, 160) : '' })
  }
  return out
}

async function messageOf(error: unknown): Promise<string> {
  const ctx = (error as { context?: Response } | null)?.context
  try { const j = await ctx?.json(); if (j?.message) return String(j.message) } catch { /* not JSON */ }
  return 'AI help is not available right now. You can still choose categories yourself.'
}

/** Sends the rows (description, amount, date only) in batches of 50. `skipCategory` is never suggested (Other, when tidying it). */
export async function askAi(rows: AiRow[], cats: Category[], subs: Subcategory[], skipCategory?: string | null): Promise<AiResult> {
  const take = rows.filter(r => r.note.trim()).slice(0, AI_MAX_ROWS)
  if (!take.length) return { ok: true, found: new Map(), left: 0 }
  const live = cats.filter(c => !c.archived && c.id !== skipCategory)
  const categories = live.map(c => ({ id: c.id, name: c.name, subs: subs.filter(s => s.category_id === c.id && !s.archived).map(s => ({ id: s.id, name: s.name })) }))
  const found = new Map<number, AiSuggestion>()
  for (let i = 0; i < take.length; i += BATCH) {
    const part = take.slice(i, i + BATCH)
    const { data, error } = await supabase.functions.invoke('suggest-categories', { body: { rows: part.map(r => ({ i: r.key, note: r.note, cents: r.cents, date: r.date })), categories } })
    if (error) return { ok: false, message: await messageOf(error) }
    for (const [k, v] of usable((data as { suggestions?: unknown })?.suggestions, part, cats, subs, skipCategory)) found.set(k, v)
  }
  return { ok: true, found, left: take.length - found.size }
}
