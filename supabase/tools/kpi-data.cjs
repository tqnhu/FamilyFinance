// Turns the rows of ops.kpi_snapshots into (1) the data files of the KPI dashboard and (2) a new section for docs/kpi-log.md.
// Usage (from the repository root):
//   node supabase/tools/kpi-data.cjs <rows.json> <out-dir>
// <rows.json> is the result of: select id, taken_at, snapshot from ops.kpi_snapshots order by id
// Writes <out-dir>/kpi-history.json, kpi-weeks.json, kpi-adoption.json, kpi-consistency.json and kpi-log-section.md.
// Only counts and percentages are read or written. Nothing here is personal data.
const fs = require('fs'), path = require('path')
const [rowsFile, outDir] = process.argv.slice(2)
if (!rowsFile || !outDir) { console.error('usage: node supabase/tools/kpi-data.cjs <rows.json> <out-dir>'); process.exit(1) }
const raw = JSON.parse(fs.readFileSync(rowsFile, 'utf8'))
const rows = raw.map(r => ({ id: r.id, taken_at: r.taken_at, s: typeof r.snapshot === 'string' ? JSON.parse(r.snapshot) : r.snapshot })).sort((a, b) => a.id - b.id)
if (!rows.length) { console.error('no snapshots'); process.exit(1) }
const first = (a) => (Array.isArray(a) && a[0]) || {}
const n = (v) => (v === null || v === undefined || v === '' ? null : Number(v))
const mondayBefore = (iso) => { const d = new Date(iso + 'T00:00:00Z'); const dow = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - dow - 7); return d.toISOString().slice(0, 10) }

function flat(r) {
  const s = r.s, date = s.taken_on, lastWeek = mondayBefore(date)
  const w = (s.q1 || []).find(x => x.week === lastWeek) || {}
  const cw = (s.q13a || []).find(x => x.week === lastWeek) || {}
  const lw = (s.q18 || []).find(x => x.week === lastWeek) || {}
  const q = (k) => first(s[k])
  return {
    date, families: n(q('q7').families),
    engaged_families_last_week: n(w.engaged_families) ?? 0, active_families_last_week: n(w.active_families) ?? 0, last_week: lastWeek,
    activation_pct: n(q('q2').activated_pct), activation_families: n(q('q2').families_old_enough),
    hours_to_first_expense: n(q('q3').median_hours_to_first_expense),
    signups_30d: n(q('q4').signups), confirmed_30d: n(q('q4').confirmed_email), reached_family_30d: n(q('q4').reached_a_family),
    wrong_codes_30d: n(q('q5').wrong_code_attempts), people_got_in_30d: n(q('q5').people_who_got_in),
    requests_90d: n(q('q6').requests), answered_90d: n(q('q6').answered), hours_to_answer: n(q('q6').median_hours_to_answer), answered_24h_pct: n(q('q6').answered_within_24h_pct),
    shared_pct: n(q('q9').shared_pct), families_that_logged: n(q('q9').families_that_logged),
    expenses_30d: n(q('q10').expenses), edited_pct: n(q('q10').edited_pct), other_pct: n(q('q10').filed_under_other_pct), uncategorised_pct: n(q('q10').uncategorised_pct),
    budgets: n(q('q11').budgeted_categories), within_budget: n(q('q11').within_budget), within_budget_pct: n(q('q11').within_budget_pct),
    bill_payments_12m: n(q('q12').payments), bills_on_time_pct: n(q('q12').on_time_pct),
    child_participation_pct: cw.participation_pct !== undefined ? n(cw.participation_pct) : ((s.q13a || []).length ? 0 : null), voluntary_saving_pct: n(q('q13b').voluntary_saving_pct),
    retention_families: n(q('q14').families_old_enough), retention_pct: n(q('q14').week_4_retention_pct),
    at_risk: n((s.q15 || {}).families_at_risk) ?? 0, photos: n(q('q16').photos),
    only_looked_pct: n(lw.pct_only_looked),
    errors_last_week: n(((s.q19 || [])[0] || {}).errors), new_issues_last_week: n(((s.q19 || [])[0] || {}).new_issues), errors_week: ((s.q19 || [])[0] || {}).week ?? null,
  }
}
// one point per day: if a snapshot was taken twice on the same date (a manual re-run), the latest one wins
const history = rows.map(flat).filter((h, i, a) => !a.slice(i + 1).some(x => x.date === h.date))
const latest = rows[rows.length - 1].s, prev = rows.length > 1 ? flat(rows[rows.length - 2]) : null, cur = history[history.length - 1]

// weekly series from the latest snapshot
const byWeek = {}
const put = (week, o) => { byWeek[week] = Object.assign(byWeek[week] || { week }, o) }
for (const x of latest.q1 || []) put(x.week, { active_families: n(x.active_families), engaged_families: n(x.engaged_families), active_members: n(x.active_members) })
for (const x of latest.q13a || []) put(x.week, { active_children: n(x.active_children), children_in_total: n(x.children_in_total), child_participation_pct: n(x.participation_pct) })
for (const x of latest.q18 || []) put(x.week, { members_opened: n(x.members_who_opened_the_app), only_looked: n(x.only_looked) })
const weeks = Object.values(byWeek).sort((a, b) => a.week < b.week ? -1 : 1)
const a7 = first(latest.q7)
const adoption = [['Tags', a7.using_tags], ['Bills', a7.using_bills], ['Goals', a7.using_goals], ['Allowance', a7.using_allowance], ['CSV import', a7.using_csv_import], ['Receipt photos', a7.using_receipt_photos], ['Savings match', a7.using_savings_match]].map(([feature, families]) => ({ feature, families: n(families) ?? 0, of_families: n(a7.families) ?? 0 }))
const consistency = (latest.q8 || []).map(x => ({ weeks_with_3_plus_expenses: n(x.weeks_with_3_plus_expenses), families: n(x.families) }))

fs.mkdirSync(outDir, { recursive: true })
const w = (f, v) => fs.writeFileSync(path.join(outDir, f), JSON.stringify(v))
// manual readings from before the database took snapshots (supabase/tools/kpi-baseline.json), kept for the trend
const baseFile = path.join(__dirname, 'kpi-baseline.json')
const baseline = fs.existsSync(baseFile) ? JSON.parse(fs.readFileSync(baseFile, 'utf8')).filter(b => !history.some(h => h.date === b.date)) : []
const historyOut = baseline.concat(history).sort((a, b) => a.date < b.date ? -1 : 1)
w('kpi-history.json', historyOut); w('kpi-weeks.json', weeks); w('kpi-adoption.json', adoption); w('kpi-consistency.json', consistency)

// the log section
const pct = (v) => v === null ? 'n/a' : v + '%'
const dd = (a, b, unit = '') => (a === null || b === null || !prev) ? '' : (a === b ? ' (same as last time)' : ` (${a > b ? 'up' : 'down'} from ${b}${unit})`)
const L = []
L.push(`## ${cur.date} (snapshot ${rows[rows.length - 1].id}, taken by the database)`, '')
L.push(`Who: ${cur.families} families. ${cur.families_that_logged ?? 0} logged expenses in the last 30 days (${cur.expenses_30d ?? 0} expenses).`, '')
L.push('| # | Measure | Result |', '|---|---|---|')
const row = (i, m, r) => L.push(`| ${i} | ${m} | ${r} |`)
const wk = (latest.q1 || []).slice(0, 6).map(x => `${x.week}: ${x.engaged_families} engaged of ${x.active_families} active`).join('; ')
row(1, 'Weekly engaged families (2+ members active)', `Last full week (${cur.last_week}): ${cur.engaged_families_last_week} engaged of ${cur.active_families_last_week} active${prev ? dd(cur.engaged_families_last_week, prev.engaged_families_last_week) : ''}. Recent weeks: ${wk || 'none'}`)
row(2, 'Activation within 7 days (3 expenses and 2 members)', `${pct(cur.activation_pct)} of ${cur.activation_families} families old enough${dd(cur.activation_pct, prev && prev.activation_pct, '%')}`)
row(3, 'Time to first expense', cur.hours_to_first_expense === null ? 'no data' : `${cur.hours_to_first_expense} hours (median)`)
row(4, 'Sign-ups, last 30 days', `${cur.signups_30d} signed up, ${cur.confirmed_30d} confirmed their email, ${cur.reached_family_30d} reached a family`)
row(5, 'Join friction, last 30 days', `${cur.wrong_codes_30d} wrong invite codes; ${cur.people_got_in_30d} people got in`)
row(6, 'Child purchase requests, last 90 days', `${cur.requests_90d} requests, ${cur.answered_90d} answered, median ${cur.hours_to_answer ?? 'n/a'} hours, ${pct(cur.answered_24h_pct)} within 24 hours`)
row(7, 'Features used (families)', adoption.map(x => `${x.feature.toLowerCase()} ${x.families}`).join(', ') + ` (of ${cur.families})`)
row(8, 'Logging consistency, last 8 weeks (families by weeks with 3+ expenses)', consistency.map(x => `${x.families} with ${x.weeks_with_3_plus_expenses}`).join('; ') || 'no data')
row(9, 'Shared use, last 30 days', `${pct(cur.shared_pct)} of ${cur.families_that_logged ?? 0} active families had 2+ people logging${dd(cur.shared_pct, prev && prev.shared_pct, '%')}`)
row(10, 'Data-entry friction, last 30 days', `${cur.expenses_30d} expenses: ${pct(cur.edited_pct)} corrected afterwards${dd(cur.edited_pct, prev && prev.edited_pct, '%')}, ${pct(cur.other_pct)} filed under Other, ${pct(cur.uncategorised_pct)} uncategorised`)
row(11, 'Budget adherence, this month', `${cur.within_budget} of ${cur.budgets} budgeted categories within budget`)
row(12, 'Bills paid on time, last 12 months', `${cur.bill_payments_12m === null ? 'n/a' : Math.round(cur.bill_payments_12m * (cur.bills_on_time_pct || 0) / 100)} of ${cur.bill_payments_12m} payments`)
row(13, 'Children', `Participation in the last full week: ${pct(cur.child_participation_pct)}. Voluntary saving, last 90 days: ${pct(cur.voluntary_saving_pct)}`)
row(14, 'Week-4 retention', `${pct(cur.retention_pct)} of ${cur.retention_families} families old enough`)
row(15, 'Families at risk', String(cur.at_risk))
row(16, 'Receipt photo storage', `${cur.photos} photos (${first(latest.q16).total_size || 'n/a'})`)
row(17, 'Review opened by a parent', (latest.q17 || []).slice(0, 2).map(x => `${x.month.slice(0, 7)}: ${x.opened_review} of ${x.families_with_a_parent_in_the_app} families`).join('; ') || 'no data')
row(18, 'People who only look', (latest.q18 || []).slice(0, 2).map(x => `week of ${x.week}: ${x.only_looked} of ${x.members_who_opened_the_app} (${pct(x.pct_only_looked)})`).join('; ') || 'no data')
row(19, 'Errors per week (from Sentry)', (latest.q19 || []).slice(0, 2).map(x => `week of ${x.week}: ${x.errors} errors, ${x.new_issues} new problems`).join('; ') || 'not recorded yet (the Sentry sync has not run)')
L.push('')
const watch = []
if ((cur.families_that_logged ?? 0) < 3) watch.push(`Small sample: only ${cur.families_that_logged ?? 0} active famil${cur.families_that_logged === 1 ? 'y' : 'ies'}, so every percentage is one family's behaviour.`)
if (prev) {
  if (cur.edited_pct !== null && prev.edited_pct !== null && Math.abs(cur.edited_pct - prev.edited_pct) >= 5) watch.push(`Corrected-after-saving moved from ${prev.edited_pct}% to ${cur.edited_pct}%.`)
  if (cur.engaged_families_last_week < prev.engaged_families_last_week) watch.push('Fewer engaged families last week than at the previous snapshot.')
}
if (cur.at_risk > 0) watch.push(`${cur.at_risk} family(ies) at risk: active before, nothing logged for 14 days.`)
if (cur.signups_30d === 0) watch.push('No sign-ups in the last 30 days.')
if (watch.length) { L.push('Worth watching next time:'); watch.forEach(x => L.push('- ' + x)); L.push('') }
fs.writeFileSync(path.join(outDir, 'kpi-log-section.md'), L.join('\n'))
console.log(`snapshots ${rows.length}; weeks ${weeks.length}; latest ${cur.date}`)
