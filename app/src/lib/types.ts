export type Member = { user_id: string; family_id: string; display_name: string; role: 'parent' | 'child'; username: string | null; created_at?: string }
export type Category = { id: string; name: string; emoji: string; budget_cents: number; archived?: boolean }
export type Expense = {
  id: string; family_id?: string; created_at?: string; member_id: string; category_id: string | null; subcategory_id?: string | null
  amount_cents: number; note: string; spent_on: string; bill_id?: string | null; tag_ids?: string[]; monthly_fee?: boolean; annual_fee?: boolean; edited_at?: string | null; edited_by?: string | null; receipt_path?: string | null
}

export type Jar = 'spend' | 'save' | 'give'
export type JarEntry = { id: string; child_id: string; jar: Jar; amount_cents: number; kind: string; note: string; created_at: string }
export type PurchaseRequest = {
  id: string; child_id: string; jar: 'spend' | 'give'; item: string; amount_cents: number
  status: 'pending' | 'approved' | 'declined' | 'cancelled'; decision_note: string; created_at: string
}
export type Allowance = {
  child_id: string; weekly_cents: number; spend_pct: number; save_pct: number; give_pct: number
  match_pct: number; next_pay_on: string
}
