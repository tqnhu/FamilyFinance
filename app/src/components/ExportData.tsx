import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth'
import type { Category, Member } from '../lib/types'
import type { Bill } from '../lib/bills'
import { BILL_HEADER, CATEGORY_HEADER, EXPENSE_HEADER, billRows, categoryRows, download, expenseRows, fetchAllExpenses, fileName, toCsv } from '../lib/exportCsv'

/** Settings, My profile: download your data as CSV files. Parents get the family's, a child gets their own expenses. */
export default function ExportData() {
  const { member } = useAuth()
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  if (!member) return null
  const isParent = member.role === 'parent'

  async function run(what: string, build: () => Promise<{ csv: string; n: number } | string>) {
    setBusy(what); setMsg(null)
    try {
      const r = await build()
      if (typeof r === 'string') setMsg({ ok: false, text: r })
      else { download(fileName(what), r.csv); setMsg({ ok: true, text: `Downloaded ${r.n} ${r.n === 1 ? 'row' : 'rows'} ✓` }) }
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'The download failed.' }) }
    setBusy('')
  }

  const expenses = () => run('expenses', async () => {
    const [e, c, m, t, sb] = await Promise.all([fetchAllExpenses(), supabase.from('categories').select('*'), supabase.from('members').select('*'), supabase.from('tags').select('id, name'), supabase.from('subcategories').select('id, name')])
    if (e.error) return `Could not read the expenses: ${e.error}`
    if (c.error || m.error || t.error || sb.error) return `Could not read the names: ${(c.error ?? m.error ?? t.error ?? sb.error)!.message}`
    return { csv: toCsv(EXPENSE_HEADER, expenseRows(e.rows, (c.data ?? []) as Category[], (m.data ?? []) as Member[], (t.data ?? []) as { id: string; name: string }[], (sb.data ?? []) as { id: string; name: string }[])), n: e.rows.length }
  })
  const categories = () => run('categories', async () => {
    const [c, sb] = await Promise.all([supabase.from('categories').select('*').order('name'), supabase.from('subcategories').select('category_id, name, budget_cents, archived').order('name')])
    if (c.error || sb.error) return `Could not read the categories: ${(c.error ?? sb.error)!.message}`
    const rows = categoryRows((c.data ?? []) as Category[], (sb.data ?? []) as { category_id: string; name: string; budget_cents: number; archived: boolean }[])
    return { csv: toCsv(CATEGORY_HEADER, rows), n: rows.length }
  })
  const bills = () => run('bills', async () => {
    const b = await supabase.from('bills').select('*').order('name')
    if (b.error) return `Could not read the bills: ${b.error.message}`
    return { csv: toCsv(BILL_HEADER, billRows((b.data ?? []) as Bill[])), n: b.data?.length ?? 0 }
  })

  return (
    <section className="card">
      <h2>Your data</h2>
      <p className="muted small">Download it as spreadsheet files (CSV) that open in Excel, Numbers or Google Sheets. {isParent ? 'You get the whole family\'s expenses, since the first one.' : 'You get your own expenses, since the first one.'}</p>
      <div className="btn-row">
        <button disabled={Boolean(busy)} onClick={() => void expenses()}>{busy === 'expenses' ? 'Preparing…' : 'Download expenses'}</button>
        {isParent && <button disabled={Boolean(busy)} onClick={() => void categories()}>{busy === 'categories' ? 'Preparing…' : 'Download categories and budgets'}</button>}
        {isParent && <button disabled={Boolean(busy)} onClick={() => void bills()}>{busy === 'bills' ? 'Preparing…' : 'Download bills'}</button>}
      </div>
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'good small' : 'error small'}>{msg.text}</p>}
      <p className="muted small">The files stay on your device. Receipt photos are not included.</p>
    </section>
  )
}
