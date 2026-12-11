import Modal from '../components/Modal'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth'
import { ambiguousAmountHint, euro, monthStart, nextMonthStart, parseEuro, today } from '../lib/money'
import type { Category, Expense } from '../lib/types'
import { changes, isSeparateBill } from '../lib/expense'
import { compressToJpeg } from '../lib/image'
import { receiptUrl, removeReceipt, uploadReceipt } from '../lib/receipts'
import { useTags } from '../lib/tags'
import { activeSubs, useSubcategories } from '../lib/subcategories'
import SubcategoryPicker from '../components/SubcategoryPicker'
import TagsPicker from '../components/TagsPicker'
import { MAX_TAGS, saveTags, tagDiff } from '../lib/expenseTags'
import { classify, patternFromNote, type Suggestion } from '../lib/classify'
import { useHistory } from '../lib/useHistory'
import { useRules, useRuleActions } from '../lib/rules'
import NoteCard from '../components/NoteCard'
import { leftAfter } from '../lib/learning'
import MoveMonthSheet from '../components/MoveMonthSheet'
import { monthName, monthOfDate } from '../lib/moveMonth'
import { useConfirm } from '../components/Confirm'
import { findDuplicate, type QuickAdd } from '../lib/quickAdd'

type Props = {
  cats: Category[]
  onClose: () => void
  onSaved: () => void
  /** Pass an expense to edit it instead of adding a new one. */
  expense?: Expense
  /** Names for the "logged by / edited by" line in edit mode. */
  nameOf?: (id: string) => string
  /** Date to start a new expense on (defaults to today). */
  defaultDate?: string
  /** Category to start a new expense in (the category page uses it). */
  defaultCategory?: string
  /** Values from an Apple Pay quick-add link: they only fill in the form, nothing is saved until the person saves. */
  prefill?: QuickAdd
}

const fmt = (iso: string) => new Date(iso).toLocaleDateString('en-IE', { day: 'numeric', month: 'short', year: 'numeric' })

export default function AddExpense({ cats, onClose, onSaved, expense, nameOf, defaultDate, defaultCategory, prefill }: Props) {
  const { confirm, notify } = useConfirm()
  const { member } = useAuth()
  const editing = Boolean(expense)
  const [amount, setAmount] = useState(expense ? (expense.amount_cents / 100).toFixed(2) : prefill?.amount ?? '')
  const [cat, setCat] = useState<string>(expense?.category_id ?? defaultCategory ?? '')
  const [note, setNote] = useState(expense?.note ?? prefill?.note ?? '')
  const [date, setDate] = useState(expense?.spent_on ?? defaultDate ?? today())
  const [subPick, setSubPick] = useState<string>(expense?.subcategory_id ?? '')
  const [tagIds, setTagIds] = useState<string[]>(expense?.tag_ids ?? [])
  const [annual, setAnnual] = useState<boolean>(Boolean(expense?.annual_fee))
  const [moving, setMoving] = useState(false)

  // Suggesting a category from the note (new expenses only). A confident suggestion is pre-selected, a less certain one is only offered.
  const { history } = useHistory(!editing)
  const { rules, reload: reloadRules } = useRules(!editing)
  const ruleActions = useRuleActions(reloadRules)
  const isParent = member?.role === 'parent'
  const tagTouched = useRef(false), annualTouched = useRef(false), subTouched = useRef(false)
  const [declined, setDeclined] = useState('') // the "remember" prompt the person said no to
  const [remembered, setRemembered] = useState('')
  const [rememberErr, setRememberErr] = useState('')
  const centsNow = parseEuro(amount) ?? undefined
  const [picked, setPicked] = useState(Boolean(defaultCategory)) // once the person taps a category, the suggestion never overrides them
  const [auto, setAuto] = useState<Suggestion>(null)
  const autoSet = useRef('') // the category the suggestion selected, so it can be taken back when the note changes
  const catsRef = useRef(cats); catsRef.current = cats
  useEffect(() => {
    if (editing || picked) return
    const s = note.trim().length >= 3 ? classify(note, history, catsRef.current, { rules, cents: centsNow }) : null
    setAuto(s)
    if (s?.source === 'rule') { // a family rule can also say which tag, and that it is an annual fee
      if (s.tagId && !tagTouched.current) setTagIds(prev => (prev.includes(s.tagId!) || prev.length >= MAX_TAGS ? prev : [...prev, s.tagId!]))
      if (s.annualFee && !annualTouched.current) setAnnual(true)
      if (s.subcategoryId && !subTouched.current) setSubPick(s.subcategoryId)
    }
    const sure = s?.confidence === 'high' ? s.categoryId : ''
    const before = autoSet.current // read now: the updater below runs later
    setCat(c => (sure ? sure : (c && c === before ? '' : c)))
    autoSet.current = sure
  }, [note, history, rules, centsNow, editing, picked])
  const suggestedCat = auto ? cats.find(c => c.id === auto.categoryId) : undefined
  // Choosing a different category than suggested: parents may turn that into a rule
  const pattern = !editing && picked && isParent && auto && cat && auto.categoryId !== cat ? (auto.source === 'keyword' && auto.matched ? auto.matched : patternFromNote(note)) : null // a known shop is remembered by its name alone, not with its town
  const promptKey = pattern ? `${pattern}|${cat}` : ''
  const chosenCat = cats.find(c => c.id === cat)
  // what the chosen category has left for the month once this is saved (new everyday expenses, parents only: budgets are theirs)
  const month = date.slice(0, 7)
  const budget = !editing && isParent && !annual ? chosenCat?.budget_cents ?? 0 : 0
  const [spent, setSpent] = useState<{ key: string; cents: number } | null>(null)
  const spentKey = budget > 0 && month ? `${cat}|${month}` : ''
  useEffect(() => {
    if (!spentKey) return
    const [id, m] = spentKey.split('|')
    const first = new Date(`${m}-01T12:00:00`)
    let live = true
    void supabase.from('expenses').select('amount_cents, category_id, spent_on, bill_id, monthly_fee, annual_fee')
      .eq('category_id', id).gte('spent_on', monthStart(first)).lt('spent_on', nextMonthStart(first))
      .then(({ data }) => {
        if (live && data) setSpent({ key: spentKey, cents: (data as Expense[]).filter(r => r.category_id === id && r.spent_on.startsWith(m) && !isSeparateBill(r)).reduce((s, r) => s + r.amount_cents, 0) })
      })
    return () => { live = false }
  }, [spentKey])
  async function remember() {
    if (!pattern || !cat) return
    setRememberErr('')
    const err = await ruleActions.add({ pattern, min_cents: null, max_cents: null, category_id: cat, tag_id: null, annual_fee: false })
    if (err) return setRememberErr(err)
    setRemembered(promptKey)
  }
  const { tags, create: createTag } = useTags()
  const { subs, create: createSub } = useSubcategories()
  const subChoices = activeSubs(subs, cat).concat(subs.filter(x => x.archived && x.id === expense?.subcategory_id && x.category_id === cat)) // an archived one stays selectable on the expense that already has it
  const sub = subChoices.some(x => x.id === subPick) ? subPick : '' // a subcategory belongs to one category: changing the category drops it
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  // receipt photo: a newly chosen one (already shrunk), a flag to drop the current one, and a link to show the current one
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null)
  const [dropPhoto, setDropPhoto] = useState(false)
  const [savedUrl, setSavedUrl] = useState<string | null>(null)
  const [photoBusy, setPhotoBusy] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const hasPhoto = Boolean(photo || (!dropPhoto && expense?.receipt_path))
  const shownUrl = photo?.url ?? (dropPhoto ? null : savedUrl)

  useEffect(() => { if (expense?.receipt_path) void receiptUrl(expense.receipt_path).then(setSavedUrl) }, [expense?.receipt_path])
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url) }, [photo])

  async function choosePhoto(file: File | undefined) {
    if (!file) return
    setErr(''); setPhotoBusy(true)
    try { const blob = await compressToJpeg(file); setPhoto({ blob, url: URL.createObjectURL(blob) }); setDropPhoto(false) }
    catch (e) { setErr(e instanceof Error ? e.message : 'This photo could not be used.') }
    finally { setPhotoBusy(false); if (fileInput.current) fileInput.current.value = '' }
  }

  async function save(e?: FormEvent, dateOverride?: string) {
    e?.preventDefault()
    const when = dateOverride ?? date
    const cents = parseEuro(amount)
    if (!cents) return setErr(ambiguousAmountHint(amount) ?? 'Enter an amount greater than 0.')
    if (!cat && !(expense && expense.category_id === null)) return setErr('Pick a category.')
    setBusy(true); setErr('')

    if (expense) {
      const patch: Record<string, unknown> = { ...changes(expense, { cents, cat, note: note.trim(), date: when, annual, sub }) }
      let newPath: string | null = null
      try {
        if (photo) { newPath = await uploadReceipt(expense.family_id ?? member!.family_id, expense.id, photo.blob); patch.receipt_path = newPath }
        else if (dropPhoto && expense.receipt_path) patch.receipt_path = null
      } catch (e) { setBusy(false); return setErr(`The photo could not be uploaded: ${e instanceof Error ? e.message : 'unknown error'}`) }
      const tagsChanged = (() => { const d = tagDiff(expense.tag_ids ?? [], tagIds); return d.add.length + d.remove.length > 0 })()
      if (!Object.keys(patch).length && !tagsChanged) return onClose()
      if (!Object.keys(patch).length) { // only the tags changed
        const te = await saveTags(expense.id, expense.tag_ids ?? [], tagIds)
        setBusy(false)
        if (te) return setErr(`The tags could not be saved: ${te}`)
        return onSaved()
      }
      // .select() lets us notice an update that matched no row (the database silently ignores edits you are not allowed to make)
      const { data, error } = await supabase.from('expenses').update(patch).eq('id', expense.id).select('id')
      setBusy(false)
      if (error || !data?.length) {
        await removeReceipt(newPath) // do not leave an unused photo behind
        return setErr(error ? error.message : 'This expense could not be changed. You may not be allowed to edit it.')
      }
      if (newPath || dropPhoto) await removeReceipt(expense.receipt_path) // the old photo is no longer used
      if (tagsChanged) {
        const te = await saveTags(expense.id, expense.tag_ids ?? [], tagIds)
        if (te) return setErr(`The expense was changed, but its tags could not be saved: ${te}`)
      }
      return onSaved()
    }

    // Opened from a link, the same payment can arrive twice (the automation may fire twice): ask before saving a copy.
    if (prefill) {
      const { data } = await supabase.from('expenses').select('note, created_at').eq('spent_on', when).eq('amount_cents', cents)
      const same = findDuplicate((data ?? []) as { note: string; created_at?: string }[], note)
      if (same) {
        setBusy(false)
        const at = same.created_at ? new Date(same.created_at).toLocaleTimeString('en-IE', { hour: '2-digit', minute: '2-digit' }) : ''
        const ok = await confirm({
          title: 'Possible duplicate',
          body: `You already have ${euro(cents)} for “${same.note || 'no note'}” ${when === today() ? 'today' : `on ${fmt(when)}`}${at ? `, added at ${at}` : ''}. Save this one as well?`,
          action: 'Save anyway', cancel: 'Go back',
        })
        if (!ok) return
        setBusy(true)
      }
    }

    // New expense. The id is chosen here so the photo can be stored under it once the expense exists.
    const id = crypto.randomUUID()
    const { error } = await supabase.from('expenses').insert({
      id, family_id: member!.family_id, member_id: member!.user_id,
      category_id: cat, amount_cents: cents, note: note.trim(), spent_on: when,
      ...(sub ? { subcategory_id: sub } : {}),
      ...(annual ? { annual_fee: true } : {}),
    })
    if (error) { setBusy(false); return setErr(error.message) }
    let photoProblem = ''
    if (tagIds.length) {
      const te = await saveTags(id, [], tagIds)
      if (te) { setBusy(false); onSaved(); return void notify(`The expense was saved, but its tags could not be saved (${te}). Open the expense to add them again.`, 'Saved, with a problem') }
    }
    if (photo) {
      try {
        const path = await uploadReceipt(member!.family_id, id, photo.blob)
        const { error: e2 } = await supabase.from('expenses').update({ receipt_path: path }).eq('id', id)
        if (e2) { await removeReceipt(path); throw new Error(e2.message) }
      } catch (e) { photoProblem = e instanceof Error ? e.message : 'unknown error' }
    }
    setBusy(false)
    onSaved()
    if (photoProblem) void notify(`The expense was saved, but its receipt photo could not be uploaded (${photoProblem}). Open the expense to add the photo again.`, 'Saved, with a problem')
  }

  async function remove() {
    if (!expense || !(await confirm({ title: `Delete this ${euro(expense.amount_cents)} expense?`, body: 'It is removed from this month\'s totals. This cannot be undone.', action: 'Delete expense', danger: true }))) return
    setBusy(true)
    // The photo goes first: once the expense is gone, nobody is allowed to touch its photo any more.
    await removeReceipt(expense.receipt_path)
    const { data, error } = await supabase.from('expenses').delete().eq('id', expense.id).select('id')
    if (error || !data?.length) {
      if (expense.receipt_path) await supabase.from('expenses').update({ receipt_path: null }).eq('id', expense.id) // the photo is already gone
      setBusy(false)
      return setErr(error ? error.message : 'This expense could not be deleted. You may not be allowed to delete it.')
    }
    setBusy(false)
    onSaved()
  }

  return (
    <>
    <Modal title={editing ? 'Edit expense' : 'Add expense'} onClose={onClose} as="form" onSubmit={save}>
        {prefill && !editing && <p className="status small" role="status"><strong>Filled in from Apple Pay.</strong> Check it, choose the category and save.</p>}
        {prefill?.problem && !amount && <p className="error small" role="alert">{prefill.problem}</p>}
        <label>Amount (€)<input autoFocus inputMode="decimal" placeholder="0.00" value={amount} onChange={e => setAmount(e.target.value)} /></label>
        <label>Note (optional)<input value={note} onChange={e => setNote(e.target.value)} /></label>
        <label>Date<input type="date" value={date} max={today()} onChange={e => setDate(e.target.value)} /></label>
        {editing && date && (
          <div className="movecard">
            <span className="small">Counts in <strong>{monthName(monthOfDate(date))}</strong></span>
            <button type="button" onClick={() => setMoving(true)}>Move to another month</button>
          </div>
        )}
        <div className="muted small" id="cat-label">Category</div>
        <div className="chips" role="group" aria-labelledby="cat-label">
          {cats.map(c => (
            <button type="button" key={c.id} className={`chip ${cat === c.id ? 'on' : ''}`} onClick={() => { setPicked(true); setCat(c.id) }}>{c.emoji} {c.name}</button>
          ))}
        </div>
        {cat && <SubcategoryPicker id="sub-label" choices={subChoices} value={sub} onChange={v => { subTouched.current = true; setSubPick(v) }} onCreate={isParent ? n => createSub(cat, n) : undefined} />}
        {pattern && chosenCat && suggestedCat && promptKey !== declined && promptKey !== remembered && (
          <div className="suggest remember" role="group" aria-label="Remember this choice">
            <strong>Remember this choice?</strong>
            <span className="small">You changed the suggestion from {suggestedCat.name} to {chosenCat.name}. From now on, put expenses that mention "{pattern}" in {chosenCat.name}.</span>
            <span className="muted small">{auto?.why}</span>
            {rememberErr && <span className="error small">{rememberErr}</span>}
            <div className="btn-row">
              <button type="button" className="primary" onClick={() => void remember()}>Remember</button>
              <button type="button" onClick={() => setDeclined(promptKey)}>Just this once</button>
            </div>
          </div>
        )}
        {promptKey && promptKey === remembered && <p className="muted small" role="status">Saved as a rule. You can see and change it in Settings, Configuration.</p>}
        {!editing && !picked && auto && suggestedCat && (
          <div className="suggest" role="status">
            <div><span className={`chip-label ${auto.source === 'history' ? 'learned' : 'rule'}`}>{auto.source === 'history' ? 'Learned' : 'Rule'}</span>
              <strong>{auto.confidence === 'high' ? `Suggested: ${suggestedCat.name}` : `Maybe ${suggestedCat.name}?`}</strong></div>
            <span className="small">{auto.why}{auto.confidence === 'high' ? ' Pick another category if this is wrong.' : ''}</span>
            {auto.confidence !== 'high' && <button type="button" className="chip" onClick={() => { setPicked(true); setCat(suggestedCat.id) }}>Use {suggestedCat.name}</button>}
          </div>
        )}
        {chosenCat && spentKey && spent?.key === spentKey && centsNow !== undefined && centsNow > 0 && (
          <NoteCard title={`${chosenCat.name} after saving`} text={leftAfter(budget, spent.cents, centsNow)} />
        )}
        <TagsPicker tags={tags} value={tagIds} onChange={v => { tagTouched.current = true; setTagIds(v) }} onCreate={createTag} />
        <label className="annual-opt">
          <input type="checkbox" checked={annual} onChange={e => { annualTouched.current = true; setAnnual(e.target.checked) }} />
          <span>Annual fee<small className="muted"> Paid once a year (insurance, membership). Not counted as monthly spending.</small></span>
        </label>

        <div className="receipt">
          {shownUrl && <a href={shownUrl} target="_blank" rel="noreferrer" title="Open the photo"><img src={shownUrl} alt="Receipt" /></a>}
          {hasPhoto && !shownUrl && <p className="muted small">Loading photo…</p>}
          <input ref={fileInput} type="file" accept="image/*" hidden onChange={e => void choosePhoto(e.target.files?.[0])} />
          <div className="btn-row">
            <button type="button" disabled={photoBusy || busy} onClick={() => fileInput.current?.click()}>{photoBusy ? 'Preparing…' : hasPhoto ? '📷 Replace photo' : '📷 Add receipt photo'}</button>
            {hasPhoto && <button type="button" disabled={busy} onClick={() => { setPhoto(null); setDropPhoto(true) }}>Remove photo</button>}
          </div>
        </div>

        {expense && nameOf && (
          <p className="muted small">
            Logged by {nameOf(expense.member_id)}
            {expense.edited_at && ` · edited by ${expense.edited_by ? nameOf(expense.edited_by) : 'someone'} on ${fmt(expense.edited_at)}`}
          </p>
        )}
        {err && <p className="error">{err}</p>}
        <button className="primary" disabled={busy || photoBusy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Save'}</button>
        {editing && <button type="button" className="link danger" disabled={busy} onClick={remove}>Delete this expense</button>}
        <button type="button" className="link" onClick={onClose}>Cancel</button>
    </Modal>
    {moving && <MoveMonthSheet from={date} title={`${note.trim() || 'This expense'}, ${euro(parseEuro(amount) ?? 0)}`} onMove={d => { setMoving(false); void save(undefined, d) }} onClose={() => setMoving(false)} />}
    </>
  )
}
