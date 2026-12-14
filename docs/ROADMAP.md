# Roadmap

What has been built, what comes next, and why. Keep this file current: change a status when work starts or finishes,
and add a line to the decisions log when something is decided.

Related documents: [ARCHITECTURE.md](ARCHITECTURE.md) (how it is built) and [USER_JOURNEY.md](USER_JOURNEY.md) (who it is for and where families drop off).

## How to read this

**Status**

| Mark | Meaning |
|---|---|
| ✅ Done | Built, tested and live |
| 🔜 Next | Ready to start, nothing blocking |
| 📋 Planned | Agreed in principle, waiting its turn |
| 💡 Later | Worth doing, but not yet |
| ❓ Decision | Needs a choice from the owner before work can start |
| 🧑 Owner | An action only the project owner can take (a dashboard setting, a purchase, a domain) |

**Complexity** (rough estimates, not promises)

| Size | Meaning |
|---|---|
| **S** | About a day. Changes the web app only. |
| **M** | A few days. Often needs a database change or careful testing. |
| **L** | A week or more, or **new infrastructure**. The app has no server of its own today, so anything that must run on a schedule or hold a secret key counts as L. |

## 1. The list at a glance

| # | Step | Status | Impact | Complexity | Depends on |
|---|---|---|---|---|---|
| 1 | Reliable sign-up and reset emails (own email sender in Supabase) | 🧑 Owner | Very high | S–M | A domain you own, an email provider |
| 2 | First-run "Get started" checklist | ✅ Done | High | S | none |
| 3 | Waiting-item badges on the tab bar | ✅ Done | High | S | none |
| 4 | Live updates (a request appears as it is made) | 📋 Planned | Medium | S–M | none |
| 5 | Email reminders and a weekly summary | 📋 Planned | Very high | L | #1 (email provider), a scheduled job |
| 6 | Help for kids who have no email address | 📋 Planned | High for ages 6 to 9 | S for a guide, M–L for the real fix | A decision on the approach |
| 7 | Monthly fees recorded automatically | 📋 Planned | Medium | M | none |
| 8 | Budgets suggested from your own history | 🟡 Partly done (Plan → Year suggests next year's everyday budgets, see #46) | Medium | S | some history |
| 9 | Receipt reading (amount and shop from a photo) | ❓ Decision | Medium | M–L | in-browser reading or an AI service |
| 10 | Offline entry (log with no signal, sync later) | 💡 Later | Medium | L | none |
| 11 | Vietnamese and other languages | ❓ Decision | High if relatives or kids need it | M | who will use it |
| 12 | More than one tag per expense (up to 5, join table) | ✅ Done | Low–medium | M | none |
| 13 | Data export (download everything) | ✅ Done | Medium | S–M | none |
| 14 | Change email, remove a member, leave a family, delete an account | 📋 Planned | Medium–high | M | decisions on what happens to someone's data |
| 15 | Automatic tests on every push | ✅ Done | High | S–M | none |
| 16 | Backups | ✅ Done (nightly, running; see `docs/BACKUP.md`) | High | S | none |
| 17 | Two Supabase dashboard settings (leaked-password protection, reset-link address) | 🧑 Owner | Medium | S | none |
| 18 | Error reporting: Sentry (nothing personal sent) and a calm fallback screen with a reference code when a screen or the whole app breaks (this also covers #48) | ✅ Done (live, verified with a real crash) | Medium | S–M | none |
| 19 | Username lookup exposes an email address | ❓ Decision | Low now, high before opening to strangers | M–L | see the decision log |
| 20 | Smaller JavaScript bundle and paging for long lists | 💡 Later | Low–medium | S and M | none |
| 21 | Privacy policy and terms | 💡 Later | Required before opening to others | S (writing), possibly legal review | none |
| 22 | Measure it: KPI queries, then first-party usage events | ✅ Done | High (shows what to build next) | S for the queries (written), M for usage events | none |
| 23 | Where the money goes: spending broken down by category, with shares | ✅ Done | High | M | none |
| 24 | Income tracking (spending as a share of income, a savings slice) | 📋 Planned | Medium–high | M–L | A decision on how income is recorded |
| 25 | Annual fees from a bank import kept out of monthly spending | ✅ Done | High | S–M | none |
| 26 | Automatic classification: rules plus learning from your own choices | ✅ Phases 1 to 3 done, phase 4 later | High (fewer "Other", faster entry and import) | M for phases 2 and 3, one new table | #25 (done) |
| 27 | Review redesigned: Month and Year with a pie, budget hints, Goals in Year | ✅ Done | High | M | #23 (done) |
| 28 | Home: left to spend, then category tiles (tightest first) | ✅ Done | High (answers "can we spend today?") | S–M | none |
| 29 | Move expenses to another month (one, several at once, whole bank import) | ✅ Done | Medium–high | S–M | none |
| 30 | A monthly bill changed to yearly removes its recorded payments (with a warning) | ✅ Done | Medium | S | none |
| 31 | Review: one period picker (month grid or whole year); Year can include yearly bills and show Flow | ✅ Done | High | S–M | none |
| 32 | Subcategories: an optional exclusive detail inside a category, each with a budget that fits inside the category's | ✅ Done | Medium–high | M | none |
| 33 | Delete a bill (keeping its payments as annual fees or everyday spending, or deleting them too) | ✅ Done | Medium | S | none |
| 34 | Year review: the Everyday and Yearly bills tiles choose what the charts count (either or both) | ✅ Done | Medium–high | S–M | none |
| 35 | Apply a new rule to earlier expenses (review, tick, apply, undo) | ✅ Done | Medium | S–M | none |
| 36 | Wide screens (900 px and up): Home as a top band (left to spend, this month against last, a pie of where the month went) over tiles and a side column; Plan with Budgets and Bills side by side under one summary, a Year tab (twelve months of budgets and bills) and the import as a table. Phones unchanged | ✅ Done | Medium | M | none |
| 37 | Category page on wide screens: summary beside a day-by-day chart (tap a day to list only that day), the list beside the subcategories with their budget bars. Phones unchanged | ✅ Done | Medium | M | none |
| 38 | Review: Month Bars view with a bar per category (budget tick) beside the list, a Spending by day chart (tap a day to list it), and every chart (pie, bars, flow; Month and Year) clickable: a click opens that category's details, lights it up and dims the rest | ✅ Done | Medium | M | none |
| 39 | Home: the month name is a picker (grid of months with totals, like Review's without the whole year); the wide band swaps Days left / About a day for a pie of the month's split | ✅ Done | Medium | S | none |
| 40 | Search by note or amount: a magnifier next to the Home list title and the Review Month tag row (grows into a box), plus an all-months search page | ✅ Done (the magnifier button was later replaced by the always-open box, see #47) | High | M | #38 (done) |
| 41 | AI help for categories: “Suggest with AI” on the bank import and Tidy up Other (edge function, family switch off by default, daily limits) | ✅ Done (needs the API key secret) | High | M | #40 (done) |
| 42 | Tidy up Other: pick category and subcategory per row, ⋯ menu (skip for now, skip this shop for good, make a rule), “Skipped for good” card | ✅ Done (skipped shops are remembered on this device only) | Medium | S | #41 (done) |
| 43 | Quiet garden redesign: new look (light and dark), growing plant, short notes that ask nothing, left after saving, What changed, child’s goal on Jars | ✅ Done | Medium | M | – |
| 44 | UI fixes from the review: one real dialog for every confirm/alert, load failures say so with Try again, page titles on every tab, named Getting started links, line icons instead of emoji | ✅ Done | High (access, truth) | M | none |
| 45 | Wide screens follow the mock-ups: a words-only top bar; Home (title, month and Add expense in one row; left to spend and the category tiles beside the pie, latest expenses and the note); Review (figure and chart as two cards, Spending by day under them, Tags and Expenses beside them); Plan (summary card, budgets beside a Coming up column with Edit and Add a bill); Jars (kid rail, paydays, and the child view with jar hints); Goals (hero goal with what-if and who is helping, compact cards beside it) | ✅ Done | Medium | M | none |
| 46 | Plan → Year suggests next year's plan from this year's figures: yearly fees and bills (and annual-fee expenses) grouped by category with last year's amount and a planned one, everyday budgets suggested from the average spent (or the busiest months, or today's), +2% / +3% / own, every line can be changed or left out, month-by-month chart, and one button that writes the budgets and bills after asking. Also a Year tab on phones | ✅ Done (nothing is written until the button; changes are kept as a draft on the device) | Medium | M | – |
| 47 | Search is simpler and always open: a plain "Search" box with a magnifier inside and a ✕ only while there is text, no instruction line. In Review it sits next to By category (matches are counted there and listed under their category) and the wide Expenses card is gone; All months has no category or tag pickers (amounts such as `>20` still work); on Home the Tag dropdown became a Tags card of chips above the expenses | Done |
| 48 | Errors per week in the weekly KPI snapshot: #18 sends the errors to Sentry; an edge function (`sentry-errors`) copies just the weekly error and new-problem counts into the private `ops` schema (migration 026); pg_cron calls it every Monday at 04:30 UTC, before the snapshot | ✅ Done: migration 026 applied, function deployed, secrets added, first sync 2026-12-10 (real counts expected from 2026-12-14) | Medium | S | none |
| 49 | Customise Home, per device: show or hide and reorder the Home cards (Latest expenses, Tags, Categories, Note and so on) with ↑↓ buttons, saved on this device only. A "Customise" button beside Add expense on wide screens, a "Customise this page" link on phones. Left to spend and Bills coming up stay locked. Mock-ups are in the Layouts canvas (Sheet, SheetPhone, Entry) | 📋 Planned (mocked up, waiting for "build") | Medium | M | none |
| 50 | Weekly KPI snapshot by the database itself: pg_cron runs the 18 KPI queries every Monday and keeps one row of counts per week in a private `ops` schema (migration 025); a weekly Claude task reads it, updates the KPI log and the KPI dashboard | ✅ Done: migration 025 applied, first snapshot taken 2026-12-10 | High (shows what to build next) | S–M | none |
| 51 | Sign in with Google: a "Continue with Google" button under the email form on Sign in and Create account (Supabase Auth, no database change); email or username with a password stays for children | ✅ Done (set up on the live project and tested by hand, including the installed iPhone app) | Medium | S | none |
| 52 | Automatic bank sync, "New from your bank": a read-only open-banking link (PSD2, through a licensed provider) that fetches new payments every day into a queue; a parent reviews and adds them with the CSV import's tools (rules, AI help, annual fees, tags, Undo). Starts in France, for our own family | 📋 Planned (mocked up in the "New from bank queue" canvas, waiting for "build" and for the bank and provider to be named) | High | L | The import review it reuses (#25, #26, #35, #41); #24 income tracking for money in |
| 53 | Apple Pay quick-add: after an Apple Pay payment an iPhone Shortcuts automation opens the app on Add expense with the amount and shop already filled in (a link like `/#add=1&amount=12.50&note=Shop`); the person picks the category and saves. Only fills the form, never saves; signed-out and unreadable-amount cases handled; a possible-duplicate warning | ✅ Done (built; still to be tested on a real iPhone: see the open points) | Medium–high | S | none |

## 2. Done in the latest release

### #2 Getting-started checklist ✅

A "Get started" card at the top of Home for the current month.

* **Parents** see: add the first expense, check the monthly budgets, invite a partner or kids, set a child's allowance (only once a child has joined), plus two optional suggestions: add a regular bill, add the app to the home screen.
* **Children** see a short list: log the first expense, look at the three jars, and the optional home-screen step.
* **Nothing to maintain.** What is done is worked out from the family's own data using light count queries: any expense, more than one member, a weekly allowance set, any bill, edited or added budget categories. Adding an expense from the card ticks it at once.
* **Budgets.** The starting budgets are real numbers we chose, so the step is ticked when they are edited, a category is added, removed or archived, or a parent presses "They look right".
* **Finishing.** The card disappears by itself when the essentials are done (optional steps never hold it open) and can be hidden with one tap. Settings → My profile has "Show the checklist again".
* **Install.** Where the browser offers it, the step gets a real Install button. Elsewhere it explains the iPhone and Android steps. Running as an installed app ticks it.
* **Known limits.** "Hidden" and "budgets look right" are remembered on the device, not in the family's data, so another phone starts afresh. The card is not shown when browsing a past month.
* **Tests.** Covered together with #3 (below).

### #3 Waiting-item badges ✅

Small red counts on the tab bar.

* **Parents:** Jars shows purchase requests waiting for an answer. Plan shows bills that are overdue or due within a week (ended bills and bills further away do not count).
* **Children:** Jars shows answers (yes or no) to their requests that they have not seen yet. Looking at Jars clears it. Answers older than two weeks never count, so a new phone does not greet a child with old news.
* **Up to date without polling.** Counts refresh on navigation, when the app comes back to the front, and straight after an action that changes them (for example approving a request lowers the badge at once). Nothing runs in the background.
* **Accessible.** Screen readers hear "2 waiting", "2 bills due" or "2 new answers".
* **Known limit.** A badge only appears when the app is open or comes to the front. It cannot alert someone who has not opened the app. That needs notifications (#5).
* **Tests.** For both features together: 17 unit tests (checklist rules, badge counting, safe local storage) and 50 browser checks (every checklist state for parents and children, install handling, hiding and bringing back, and the badges for parents and children including live refresh).

### Upcoming bills highlighted in Plan ✅

Plan → Bills now shows which bill is next.

* **"Coming up" card at the top:** one row per bill that is overdue or due within 30 days, soonest first, with the amount, a countdown in plain words ("4 days overdue", "Due in 3 days", "Due today") and a Mark paid button. A monthly bill left unpaid for months shows once, with "+N more unpaid".
* **Three levels, each with words and an icon so colour is never the only signal:** overdue (⚠️, red), due within a week (⏰, amber), due within 30 days (🗓️, green). Nothing due says so.
* **Bill cards** are ordered by what is due next, carry a coloured edge and a countdown chip, and the next unpaid date inside each card is tinted and bold. Far-off bills just say "Next due …".
* **The Plan tab badge now counts bills, not due dates**, so it agrees with the list (a monthly bill that is months behind counts once, not as "9+").
* **Tests.** 10 new unit tests and 30 browser checks (ordering, level boundaries at 0, 7, 8, 30 and 31 days, marking paid from the list, the badge agreeing with the list, monthly bills, already-paid dates, accessibility).

**#35 Apply a rule to earlier expenses ✅.** Saving a rule in Settings, Configuration (or making one from 'Learned from you') now opens a review: the earlier expenses the rule matches and would change, each saying what changes (category, subcategory, tag added, becomes an annual fee). All are ticked to start; untick any, or Select none, then 'Change N expenses'. An Undo restores the old category, subcategory and annual-fee flag and takes the added tag off again. Looks through the latest 1,000 expenses; bill payments are never offered (they are changed on the Plan page). Not offered after 'Remember this choice' on Add expense or a bank import, which make rules quietly. No database change.

**#34 Year review: Everyday and Yearly bills tiles ✅.** The two tiles under the year total are tapped on and off, replacing the old 'Include yearly bills and annual fees' switch. Everyday alone is the start (as before); Yearly bills alone fills 'Where the money went', the category rows and 'Spending by month' with the yearly bills and annual fees (the other two tiles become 'A month to put aside' and 'Heaviest month', and the budget line and 'How the mix changed' are left out); both on adds them together (a row says how much of a category is yearly bills, and opens into its everyday spending and the bills and fees in it, by name). One tile always stays on. The big total never changes. The choice is not remembered: Year opens on Everyday each time. No database change; the names come from one extra read of the year's yearly bills and annual fees (not available while a tag is chosen).

**#33 Delete a bill ✅.** A bill can now be deleted from Edit bill (before, only ended). With recorded payments the person chooses: convert them (the bill goes, its payments stay as annual fees for yearly, half-yearly and quarterly bills, or as everyday spending for a monthly one, so no past month or year changes and they can be edited like any expense), or delete the payments with it; with none, one confirmation. Done by the database function `delete_bill` (migration 022), parents only.

**#32 Subcategories ✅.** Decided: a subcategory is an exclusive detail inside one category (Electricity or Internet under Home & bills); tags stay the cross-cutting topics (a trip). An expense keeps its category and may have ONE subcategory of it (optional); bills and classification rules can carry one too, and a bill's payments inherit it. Budgets exist on the category AND on each subcategory, and the subcategory budgets can never add up to more than the category's (enforced by database triggers; the category budget cannot be lowered below them either). The category budget stays what Home and the tiles use. Review: a category row opens into its subcategories with their budget bars (Month) or yearly budgets (Year), plus a 'No subcategory' line; Flow's third level shows them; a category without subcategories in use keeps showing its tags. Archiving a subcategory frees its budget and keeps the expenses attached. The expenses CSV has a subcategory column and the categories CSV lists subcategories under their category. Bank import has a Subcategory choice per row (filled by a rule, reset when the row's category changes, remembered in the rule with the category). The category page has a single-choice Subcategory filter (All, each one with its amount, No subcategory; kept in the address as `&sub=` and while stepping months) that narrows the total, its budget bar (the subcategory's own budget) and the list; with All chosen the list is grouped by subcategory with a subtotal each. Not built: suggesting a subcategory from history (only a rule can set one).

**#31 Review period picker ✅ (option A of the mock-ups).** The Month | Year tabs are gone. One button ("November 2026 ▾", or "2026") opens a sheet with the whole year at the top and a 4 by 3 grid of months, each with its everyday total; the arrows beside it still step one month or year. Months that have not started cannot be opened; Month looks back 24 months and Year 10 years. In **Year**: a switch **Include yearly bills and annual fees** counts them in their categories (pie, bars, flow and the mix) instead of keeping them apart (off by default); **Flow** is offered on screens 600 px and wider (two levels: total, categories). No database change: the grid uses `year_summary`.

### #27 Review: Month and Year ✅ (replaces the Breakdown tab of #23)

Review now has three tabs, **Month**, **Year** and **Tags**.

* **Month** opens on the current month; the arrows go back up to 24 months. It shows the total, the comparison with the month before (same days for the current month, the whole month for a finished one; on by default), the share chart, and the category list with tags and budget hints.
* **Pie by default**, with a name and share on every slice (leader lines, labels kept apart), a **Bars | Pie** switch (and **Flow** on screens at least 600 px wide), remembered on the device.
* **Budget hint** on each category that has a budget: a thin bar and a sentence ("€280 left of €1,000", "€120 left of €600, nearly used" from 80%, "€60 over its €300 budget"; "Ended €190 under its €1,000 budget" for a finished month). Words as well as colour. Budgets are today's budgets.
* **Year** shows the total and tiles, **Where the money went** (pie or bars; Bars keeps the yearly budget marks), **Spending by month**, **How the mix changed** and **Goals** (always today's progress).
* **Removed:** the Breakdown tab, the old "This month" review cards (Wins, Comfortably within budget, Worth a look), the "For your family meeting" card, and the Goals card on the month page (now in Year).
* **Wide screens (900 px and up).** Only the Review page grows, from the phone column to at most 1,120 px, centred. Month has two columns (the chart left, the category list right; 440 px with the pie, 340 px with Flow); Year puts the pie and its list side by side, draws Spending by month across the full width, and puts How the mix changed beside Goals. Below 900 px nothing changes. **Flow gets three levels on a wide screen**: month total → categories → the tags of the category picked in the list (the list rows then act as a picker, and a link opens that category's expenses). Between 900 and 1,180 px the diagram takes the full width with the list underneath; from 1,180 px the list sits beside it. Between 600 and 900 px Flow stays the compact two-level diagram. Navigation is unchanged (the bottom tab bar).
* **Tests.** 22 unit tests for the pie geometry, the budget hint, the stored choice and the flow tags level, and 89 browser checks.

### #23 Where the money goes ✅ (now inside Month and Year, see #27)

Shows where the money went and what share that is.

* **Month or year**, with a stepper. The month view is compared with the same days of the month before (a finished month with the whole of the one before). The comparison is **on by default** and can be switched off.
* **One bar and a ranked list.** A single share bar shows every slice at once. The list under it gives each category's amount and percentage, and how it moved ("▲ €60 vs Oct"). The five biggest categories get their own row, the rest are grouped as "N more categories" (a single leftover category is never hidden inside a group). Shares are rounded so that they add up to exactly 100.0%.
* **Tap a row to see inside it.** A category shows its tags with each tag's share of the category ("No tag" last), and a link to every expense in it (the existing category page). The group shows the categories inside it.
* **Year view** adds the average per month and a 12-column chart of how the mix changed from month to month.
* **Flow diagram.** On screens at least 600 px wide there is a List / Flow switch: all spending flowing into its categories, drawn to scale. Phones keep the list.
* **Same rules as Home.** Monthly fees count as everyday spending; yearly and other non-monthly bills are never inside the shares and are reported in a note with a link to Plan.
* **No database change.** Months read the expenses directly, the year reuses `year_summary`.
* **Not included yet.** Spending is the whole (there is no income to compare with, see #24). The flow diagram stops at categories: tags are shown in the list. Months are read up to the usual 1,000-row limit (#20).
* **Tests.** 16 new unit tests (rounding to 100, grouping, comparison windows, tags, year, flow geometry) and 52 browser checks.

### #25 Annual fees marked on expenses (bank import fix) ✅

**The problem.** A yearly payment that arrived through a bank import (an insurance, a club membership) was an ordinary expense, so it inflated that month's spending, budgets and shares. Only payments made through Plan → Bills were kept apart.

**The fix.** Any expense can be marked as an **annual fee**. It then behaves like a yearly bill payment: left out of the month total, the budgets, the category pages and the Breakdown shares, and reported as "kept apart" instead (and in the Year view as a yearly bill).

* **In the import review** every row has an "Annual fee" checkbox. It starts ticked when the description says annual, yearly, per year or jaarlijks (a hint only, marked with a sparkle, and your choice always wins). A line under the list says how many rows (and how much) will be kept apart.
* **On the expense form**, new or existing, there is the same checkbox, so a mistake can be fixed later and a manual entry can be marked too.
* **Still visible.** An annual fee stays in the Home and category lists with an "annual fee" label, so it can be found and un-marked. Home and the category page say how much is kept apart.
* **Database.** Migration 014 adds `expenses.annual_fee` (off by default, so nothing existing changes) and makes `year_summary` report it as kept apart. The app only sends the field when it is ticked. **Apply migration 014 before using the checkbox.** Until then, ticking it fails with a clear error; everything else works.
* **Rules.** Anyone can mark their own expenses, parents any, other families none. Bill payments cannot be flagged. Marking does not count as an "edit" in the edited-by stamp.
* **Not covered.** Tag totals still include annual fees (they add up everything with that tag, bills included). Existing imported expenses are not flagged automatically; open one and tick the box.
* **Tests.** 12 database checks, 6 unit tests and 33 browser checks.

## 3. The rest of the list

### A. Onboarding and retention

**#1 Reliable sign-up and reset emails 🧑.** Confirmation and password-reset emails come from Supabase's built-in sender, which allows only a few emails an hour for the whole project. One missing email ends a family's journey, so this is the biggest early drop-off risk. Almost no code is needed: choose an email provider, connect it in the Supabase dashboard (Authentication, SMTP settings), and add the DNS records the provider asks for. **Needs from you:** a domain you own, and an account with an email provider. Also the base for #5.

**#4 Live updates 📋.** Use Supabase realtime on a few tables (purchase requests, expenses) so a request appears on a parent's open screen as it is made. Row-level security still applies. Only helps while the app is open, so it complements rather than replaces #5.

**#5 Email reminders and a weekly summary 📋.** The strongest retention lever: a nudge when nothing was logged for several days, a bill due, a request waiting, a monthly family summary. New infrastructure: a scheduled job, an email provider (shared with #1), message templates, an unsubscribe and per-person preferences, and care with kids' addresses (a parent's address may be used for a child). Phone push is a further step and works on iPhones only for installed apps. Suggested phases: reminders first, then the summary.

**#6 Kids with no email address 📋.** A child under about ten has none. Three routes: (a) a short guide, using a plus-address the parent controls, such as `name+mia@gmail.com`, so confirmation lands in the parent's inbox (S); (b) parent-created child accounts through a server holding an admin key (L); (c) children managed by a parent without a login of their own, which changes the data model (M–L). Do (a) now, decide (b) or (c) later.

### B. Core product

Open items come first, then what is already built.

#### Still to do

**#7 Monthly fees recorded automatically 📋.** Today a parent taps Mark paid every month. Do it the way allowances work: when someone opens the screen, record what is due, so no new infrastructure is needed. The care is in three places: amounts that vary, the same month recorded twice, and showing the amount as an estimate that can be corrected.

**#8 Budgets suggested from history 🟡.** Mostly covered: Plan → Year (#46) suggests next year's everyday budgets from the average spent, or from the busiest months. What is left is a shorter offer for new families, "set budgets from the last three months". Client only.

**#9 Receipt reading ❓.** Two routes, and the choice is yours.

* **In the browser:** free and private, but less accurate, and it adds a large download.
* **An AI vision service:** accurate, but it needs a server that holds a key, costs per receipt, and sends receipts to a third party.

Either way a "check and confirm" screen is needed before anything is saved. **Needs from you:** which route.

**#10 Offline entry 💡.** Log an expense with no signal and send it later. This needs a local queue, conflict handling and background sync, and iPhones limit what a web app can do in the background.

**#11 Other languages ❓.** Vietnamese first, if relatives or kids need it. All on-screen text moves into translation files, which then have to be translated and kept up to date. Money stays in euros. **Needs from you:** who would use it.

**#24 Income tracking 📋.** The breakdown shows shares of *spending*. Showing shares of *income*, with a Savings slice as bank apps do, needs:

* a way to record income (a new table and a screen to add or repeat it);
* a decision on who may see it, since a child should not see the parents' income.

Planned for later, once the breakdown has been in use for a while.

#### Built

**#12 More than one tag per expense ✅.**

* **Storage:** a join table `expense_tags(expense_id, tag_id)` (migration 017; `expenses.tag_id` was removed). At most 5 tags per expense.
* **Totals:** an expense counts in full under every tag it carries, with no equal split. Per-tag totals can overlap and add up to more than total spending.
* **Filtering:** choosing several tags in Review narrows the view to expenses that have *all* of them (migration 018). "No tag" stands alone.
* **Not built:** a "group by tag" view of Month, because of that overlap.
* **Where things live:** Review's old Tags tab became a tag filter on Month and Year. Tag and rule management is in Settings, Configuration.

**#13 Data export ✅.** Settings → My profile → "Your data" downloads CSV files, built on the phone from what the person may already see.

* **Everyone:** their expenses, oldest first (a parent gets the whole family's), with date, amount in euros, category, note, tags, who spent it, kind (everyday, monthly bill, yearly bill, annual fee), whether there is a receipt, and when it was added or edited.
* **Parents also:** categories with budgets, and bills with how often and the yearly cost.
* **Details:** long histories are fetched in pages of 1,000. Text that a spreadsheet could run as a formula (starting with `=`, `+`, `-` or `@`) gets a leading apostrophe, and a byte-order mark makes Excel read accents correctly.
* **Not included:** receipt photos, jars, goals and requests. A full zip of everything is a later step if people ask.

**#26 Automatic classification ✅ (phases 1 to 3 live; phase 4 later).** Expenses are sorted into categories, and optionally given a tag or the annual-fee flag, from rules and from what the family has taught it. Mock-ups: [Automatic classification](https://claude.ai/artifact/LKEbsgq2CgqB8qMwNjyur1) (sample data). An optional AI step is listed separately as #41.

*How it decides, in order:*

1. The family's own rules, most specific first.
2. What it learned from the family's corrections (at least 3 consistent examples and none that contradict them).
3. Starter rules for common shops.

If none is sure, the category stays empty and the person is asked. A guess is never saved without being shown first.

*What the person sees:*

* Every suggestion says why: **Rule**, **Learned** (with how many times) or **Unsure**, plus a "Why this suggestion?" link.
* Confident suggestions are pre-selected on the expense form (3 or more consistent earlier expenses, or a starter rule). Weaker ones (2 examples) are only offered with a "Use" button.
* Children get suggestions too, but never see or change rules.

*Learning is deliberate.* Only a category the person changes on the expense form or in the import review is learned, and only after "Remember this choice?". Nothing is learned silently. Learned patterns wait in Plan → Rules → "Learned from you" until a parent presses "Make a rule".

*Rules.* "When the description contains … (and the amount is between … and …), put it in category …, with tag …, as an annual fee." Case, accents and spaces are ignored. Each rule can be switched off, and a preview shows which earlier expenses it would match. Parents manage rules.

*Where it shows:* Add expense (a pre-selected chip), the bank import (an "N of M sorted automatically" summary and a "Needs you" filter), Plan → Rules, and Tidy up Other.

*The phases:*

* **Phase 1 ✅.** One shared engine (`lib/classify.ts`) used by Add expense and the import, a European starter list (NL, BE, DE, FR, ES, IT, UK/IE, Nordics, PL, AT, CH) that also understands other names for a category (Food, Supermarket, Leisure, Travel…), and a label and reason on every suggestion. No database change. What it learns still comes from the family's latest 1,000 saved expenses.
* **Phase 2 ✅ (apply migration 015 to use it).** A `classification_rules` table: family, text, optional amount range, category, tag, annual-fee flag, and a status of on, off or dismissed. At most 300 rules per family; everyone in the family can read them and only parents change them. Plan → Rules shows how much is in Other, "Learned from you" (a text seen at least 3 times and nearly always in one category, not already a rule or a starter shop) with Make a rule / Not this one (a turned-down pattern is never offered again), Your rules (switch, edit, delete, preview) and the starter list. "Remember this choice?" appears on the expense form when a parent changes a suggestion, and the import has a "Remember the categories I choose here" option, one rule per shop. Rules always win over history and the starter list. Until the migration is applied everything else works and the Rules tab explains that it cannot save.
* **Phase 3 ✅.** **Tidy up Other** (Plan → Rules → "Tidy up Other…") proposes categories for past expenses filed under Other (not bill payments; up to 500, newest first). Other is never suggested, and what was filed in Other teaches nothing. Each row says where it would go and why. The sure ones (rules, starter shops, 3 or more consistent examples) are ticked, and weaker ones are unticked and marked "maybe". Nothing changes until "Move N expenses" is pressed. A rule's tag and annual-fee flag are applied too, and an existing tag is never overwritten. Updates are grouped, so many rows move per request, and moved expenses show as "edited by" the parent. **Undo this move** restores exactly what changed, but only while the screen is open. 5 unit tests and 26 browser checks.
* **Phase 4 (later).** More starter lists by country, suggestions from the amount or the day of the month (recurring payments), and an undo that survives leaving the screen.

*Privacy and safety.* The rules engine runs inside the family's own data, and no description leaves it. Rules are family-wide and protected by row-level security like categories. Wrong suggestions are caught by the review step, and re-sorting past expenses always previews first.

*Measuring it.* The share of expenses in Other is measurable already. How often a suggestion is accepted becomes measurable with the usage events from #22.

*Decided.* A European starter list. Children get suggestions. Confident suggestions are pre-selected and weaker ones are only offered.

### C. Account and family management

**#14 Change email, remove a member, leave a family, delete an account 📋.** Email change is simple. The hard part is deciding what happens to a person's expenses, and to a child's jars, when they leave. Deleting an account needs a server function with an admin key.

### D. Trust, safety and engineering health

**#15 Automatic tests on every push ✅.** `.github/workflows/tests.yml` runs on every push and pull request, in three parallel jobs: types, unit tests and the build; the database checks against a Postgres 16 service (`supabase/tests/run-all.sh`); and the browser checks with Playwright (`app/e2e/run-all.sh`, one retry per script, output kept as a download when it fails). Vercel still deploys `main` on its own, so a red run is a warning to look, not a block; making it a block means turning on branch protection with these checks required, or setting Vercel to wait for them (a GitHub or Vercel setting, not code). Not run: the linter, which still reports warnings.

**#16 Backups ✅.** Built as a nightly GitHub job (`.github/workflows/backup.yml`, `docs/BACKUP.md`): dump, restore check, lock with a public key, keep 90 days as a run artifact. Set up by the owner and running: the key pair and the two secrets are in place, the first manual run was green and produced an artifact. Longer storage (a cloud bucket) and receipt photos are not covered. Earlier note: This is family financial data. Check what the Supabase plan includes: point-in-time recovery needs a paid plan, and a scheduled export is the cheaper fallback.

**#17 Two dashboard settings 🧑.** (a) Leaked-password protection (Authentication in Supabase; it may need a paid plan). (b) The app's address under Authentication → URL Configuration, as both Site URL and Redirect URLs, so password-reset links return to the app.

**#18 Error reporting ✅.** Decided: Sentry. A screen that cannot be drawn shows a calm message ("This screen hit a problem": Try again, Go to Home, a reference code) with the tab bar still there; if the frame itself breaks, a last-resort screen offers Reload the app. Each failure is sent once with the error kind, its stack, the screen name, the app version and the same reference code; names, notes, amounts, emails, the request, breadcrumbs and the signed-in user are removed before sending, and lost-connection noise is dropped. Reporting is off unless `VITE_SENTRY_DSN` is set (Vercel, Production). Failures outside drawing (a button handler, a rejected promise) are reported but show nothing.

**#48 Errors per week in the KPIs ✅.** Sentry (#18) holds the errors; the KPI snapshot reads only the database. So every Monday at 04:30 UTC pg_cron runs `ops.sync_sentry()`, which calls the edge function `sentry-errors` through pg_net. The function asks Sentry's API (read-only token, Supabase secrets) for the number of errors and of new problems in each of the last 8 complete weeks and saves only those two numbers per week in `ops.sentry_weekly` (migration 026); no error text, user or address is read. The 05:00 snapshot includes them as query 19, and the KPI log and dashboard show them. Decisions taken: complete weeks only (the running week is left out); the function connects to the database directly because `ops` is not exposed; it is deployed without sign-in verification and checks its own shared secret (kept in Vault and in the function's secrets). Setup and secrets are in [kpi-weekly.md](kpi-weekly.md). The 9 December crash test falls in the week starting 7 December, so the first real count arrives on 14 December.

**#19 Username lookup exposes an email address ❓.** Signing in with a username works by asking the database for the email behind it, and the function must be callable before sign-in. Anyone who knows a username can therefore learn that person's email. Options: keep it, remove username sign-in, or move the lookup behind a rate-limited server function (M–L). Decided to keep it for now (see the log).

**#20 Bundle size and long lists 💡.** The browser downloads one large file, and plain lists are capped at about 1,000 rows per request. Splitting the code is S. Paging the monthly lists is M.

**#21 Privacy policy and terms 💡.** Not needed for your own family. Required before opening the app to others, because it holds children's data. The writing is S and may need legal review.

**#51 Sign in with Google ✅.** The login screen has a "Continue with Google" button under the email form (mock-up B), on both Sign in and Create account. It calls Supabase Auth's Google provider and comes back to the app; a new Google user then goes through Setup and Choose username like anyone else. Email or username with a password stays, since children often have no Google account. No database change. Browser checks: 11 (`google-signin`). The one-time setup (owner only) is done, and the full round trip with a real Google account was tested by hand on the live site and works. For a new project it is: (1) Google Cloud: create an OAuth client "Web application" and the consent screen (basic scopes only; publish it from Testing to Production); allow the redirect `https://<project>.supabase.co/auth/v1/callback`. (2) Supabase dashboard, Auth, Providers, Google: paste the client ID and secret, and add the Vercel address under Auth, URL configuration, Redirect URLs. (3) Check that email confirmation is on, because Supabase links a Google sign-in to an existing password account with the same email. Also tested by hand in the installed PWA on iPhone: Google's page opens and returns to the app.

**#52 Automatic bank sync 📋.** *Why:* typing or importing a CSV every month is the main chore left. *What:* a parent connects a bank once; the app then checks a few times a day and puts new payments in a "New from your bank" queue. Nothing becomes an expense until a parent adds it. *Mock-ups:* the "New from bank queue" canvas (connection panel, the queue, the Home banner with a renewal reminder, and the state after adding).

*Decisions taken:* (1) **Review queue, not automatic insert.** Rows are suggested like in the CSV import (rule, learned, unsure, AI help, annual fee, tags, Undo); rows that need a category start unticked; pending payments, money in and possible duplicates are set aside and never added silently. (2) **Start in France, for our own family.** The bank and the provider are chosen once the bank is named. (3) **Our own family first, open to other families later.** The free personal tier of a provider such as Enable Banking only covers a private person's own accounts; opening it to other families needs a commercial agreement with the provider (and a check of what the regulator requires), plus a per-account cost, so that is a separate decision.

*How it works:* an edge function starts the bank approval (the person logs in at their own bank, never in FamilyFinance) and receives the answer; another one, run daily by pg_cron, fetches the new payments into a private staging table; the bank's own transaction number becomes the duplicate key on `expenses` (so the same payment is never added twice). Provider keys and the bank session live only in Vault or a private schema, never in the browser; connecting and disconnecting are parent-only and enforced in SQL; we keep only the date, amount, description and bank reference (no IBAN, balance or login); disconnecting deletes the link and the rows not yet added; bank text is kept out of Sentry reports.

*Limits to know:* the bank approval ends every 180 days (PSD2), so a parent re-approves about twice a year (the app reminds them 14 days before); banks allow about 4 unattended refreshes a day; "pending" payments change before they are booked; refunds are money in, which the app does not track until #24.

*Phases:* **0** (small, no new risk): make the CSV import remember each bank's columns, show "last imported up to", and use the bank's own reference as the duplicate key when the file has one. **1** (pilot): the sync for our own family on the provider's free personal tier. **2**: decide about other families (agreement, cost, GDPR paperwork). *Estimate:* phase 0 about 1–2 days; phase 1 about 1.5–2 weeks (migration and tests 1 day, edge functions 3–4 days, screens 2–3 days, tests and security review 2 days), plus owner setup (provider account, keys and redirect addresses as Supabase secrets, testing with the real bank). Ongoing: re-approvals, bank API changes, and the provider's per-account fee if it is ever opened up. *Not verified yet:* that the French bank is covered, the provider's current terms, and what the regulator requires for other families.

**#53 Apple Pay quick-add ✅.** *Why:* entering expenses is the main weekly chore, and card payments are most of it. *What:* a parent or child sets up, once on their own iPhone, a Shortcuts automation that runs after each Apple Pay payment and opens FamilyFinance with the amount and the shop in the address. Add expense then opens with Amount and Note filled in, the category suggested as usual (rule, learned, unsure), and the person taps Save. *Mock-ups:* the "Apple Pay quick-add" canvas (a "Add from Apple Pay" card in Settings, Configuration with the link to copy and the steps; a sketch of the iPhone setup; the filled-in form; the cases below).

*Decisions taken:* (1) **The link only fills in the form; nothing is ever saved from it**, because anyone could send someone a link. (2) The amount is read with the same strict reader as typed amounts (`parseEuro`), so an unclear one such as "1,000" is refused and the field is left empty with a message, never guessed; the note is cut to the usual length and shown as plain text. (3) The link uses `#` (not `?`), so the amount and shop are never sent to any server and stay out of hosting logs; the parts are also removed from the address once the form is open, so they stay out of the browser history and error reports. The older `?add=1&…` form still works. (4) Signed out: the app keeps the values on this device while the person signs in (also through Google, which returns to the app's main address) and then opens the form. (5) Everyone can use it, children included, since everyone can add their own expenses. (6) **A possible-duplicate warning** ("You already have €12.50 for 'Shop' today, added at 14:02. Save anyway?") appears when the form was opened from a link, because the automation can fire twice; whether the same warning should apply to every manual expense is still to decide (it would also help the CSV import).

*Built:* reading and checking the link (pure logic in `lib/`, with unit tests), opening Add expense with the values, the signed-out carry-over, the duplicate check, the Settings card with a copy button, and one browser script. No database change. *Estimate:* about 1 day. *Open points, still to test on a real phone:* (a) Shortcuts cannot list FamilyFinance as an app because it is a web app, so the automation uses the generic "Open URLs" action with the link; (b) that action may open the link in Safari instead of the installed home-screen app, and Safari has its own sign-in; (c) Apple's Transaction automation (the amount and shop it passes, and whether iOS runs it immediately or asks for a tap after each payment) is not verified and differs by iOS version, so it needs a quick test on a real phone. *Limits:* it only covers Apple Pay payments (not card payments made another way, or transfers), and every person sets it up on their own phone; for other families the Settings card is the instruction.

**#22 Measure it ✅.** [kpi-queries.sql](kpi-queries.sql) holds 18 read-only queries behind the metrics in section 7, checked against a scratch database; the database now runs them itself every Monday (#50), including Sentry's weekly error counts (#48). Usage events are built (migration 019): when a person opens Home, Jars, Goals, Review, Plan or Settings, the app tells the database once per screen and person per page load (`record_usage`), and the database keeps one row per person, screen and day (`usage_events`: family, member, screen, day; no amount, note, name or email). Clients cannot read or write the table; only the owner reads it in the SQL editor. Decisions taken: children's visits are recorded the same way, as a count per member; rows older than 400 days are deleted now and then by the function itself (no scheduled job); nothing about it is shown in the app. Two queries use it: monthly review opened (#17) and people who only look (#18). Events start from the day the migration is applied, so those two have no history before it.

## 4. Suggested order

1. **Quick and high impact:** #1 reliable emails (needs you), #17 two dashboard settings (needs you), #53 Apple Pay quick-add (built; needs a test on a real phone), and running the KPI queries (#22) weekly. #15 tests, #16 backups, #18 error reporting and #13 data export are done.
2. **Medium effort:** #7 automatic monthly fees, the rest of #8, #14 account management, #4 live updates, #49 Customise Home, and the guide from #6.
3. **Bigger bets:** #52 automatic bank sync (start with its phase 0, the smarter CSV import), #5 email reminders and summary (reuses #1), #9 receipt reading, #11 Vietnamese, #10 offline entry, and the real fix for #6.

**What changes the order.** If the app stays within your own family, #19 and #21 can wait. If you plan to open it to others, they move to the front, together with #1 and #5.

## 5. What has been built so far

* **Foundations.** Family accounts with parent and child roles, sign-in by email or username, euro expense entry, monthly budgets, a dashboard.
* **Kids' money.** Spend, Save and Give jars, weekly allowance, purchase requests with parent approval, an optional savings match, badges and streaks.
* **Saving together.** Shared family goals with a time-to-goal estimate and a "what if" slider.
* **Planning.** Budget management (add, rename, archive categories), a bills tracker (yearly, half-yearly, quarterly, monthly) with reminders, monthly fees counted as everyday spending, a Month and a Year review with a pie of where the money went, budget hints and goals.
* **Working with the data.** Edit and delete expenses, browse older months, receipt photos, CSV bank import with undo, tags with month, year and all-time totals, a Home tag filter and bulk tagging, category previews and detail pages, and where the money goes with shares as a pie, bars or a flow diagram.
* **Search and layout.** One simple always-open search box (Home, Review Month, all months), Home tags in their own card, wide-screen layouts for Home and Review, a year plan that suggests next year's budgets and groups yearly bills by category.
* **Reliability.** Calm fallback screens when a screen or the whole app breaks, reported to Sentry with nothing personal and a reference code (live and verified).
* **Accounts and family.** Forgot-password, an account menu with My profile and Family settings (name, members, invite codes with copy and a ready-made invitation, replacing leaked codes), forgiving invite codes.
* **Security.** Row-level security on every table, column-level permissions, money rules inside the database, signed-out visitors limited to one function, checked against Supabase's security advisor.
* **Quality.** 562 database checks, 376 unit tests and about 1,158 browser checks, plus architecture and user-journey documents.

## 6. Decisions log

| Decision | Choice | Why | Revisit when |
|---|---|---|---|
| Currency and language | Euro, English only | The family's brief | Relatives or kids need another language (#11) |
| Tags per expense | One | Tag totals then add up exactly to total spending | Someone needs overlapping tags (#12) |
| Tag names | Visible to the whole family | Simplicity | A parent needs a private tag |
| Kids' sign-up | Needs a real email address, a parent may help | Username-only sign-up was not wanted | #6 |
| Username sign-in | Kept, with the email lookup exposure | Convenient, and fine for a private family app | Before opening the app to strangers (#19) |
| Bills | Monthly fees count as everyday spending, the rest are kept apart | One big payment should not wreck a month | A parent wants them counted too |
| Review layout | Three tabs (Month, Year, Tags); the shares are inside Month and Year; Pie is the default, remembered per device; five biggest categories, the rest grouped; comparison on by default; no review cards or family-meeting prompt | Reads best at phone width; the comparison answers "is this normal?" straight away | Families ask for other names or more slices |
| Annual fees | A flag on any expense, kept apart like a yearly bill, still listed and editable | Simplest fix that also covers bank imports, with no new screens | Families want yearly bills on Plan to be created from an imported payment |
| Classification | European starter list; children get suggestions; confident ones pre-selected, weaker ones offered | A pre-filled wrong category is caught by the label and reason shown beside it | Wrong pre-selections are reported often (raise the confidence bar) |
| Breakdown scope | Spending only; income is planned later (#24) | The app has no income today | A parent asks to see spending against income |
| Notifications | In-app badges now, email later | Email needs infrastructure and an email provider | #1 is done |
| KPIs | First-party and family-level; north star is weekly engaged families; targets are provisional | Privacy for a family and children's app, and only a few families so far | There are enough families for the percentages to mean something |
| KPI queries | Run every Monday by the database itself (pg_cron, migration 025) into a private `ops` schema that the API does not expose; one row of counts per week. The SQL editor still works for a one-off run | A weekly habit nobody has to remember, and no result can be lost. Nothing in `public`, because the API exposes it and the queries read across all families | A real admin area exists |
| Errors per week in the KPIs | An edge function copies weekly counts from Sentry into the private `ops` schema with a read-only token | The snapshot reads only the database and Sentry holds the errors; only counts are kept, never error text, users or addresses | Sentry's own reports or alerts are enough, or there are more projects to cover |
| Bank sync | Rows land in a review queue; a parent adds them; pending, money in and possible duplicates are set aside; start in France for our own family | A wrong category or a pending payment that later changes should never quietly distort budgets, and bank data is sensitive | Families ask for rows that match a rule to be added automatically, or a bank cannot give clean data |
| Apple Pay quick-add | The link pre-fills Add expense and never saves; unclear amounts are refused, not guessed | Anyone could send a link, and a wrong amount or category should be seen before it counts | Apple's automation proves reliable and families want one-tap saving |
| Checklist and badge memory | On the device, not in the family's data | No new database tables needed | A family wants it shared between phones |

## 7. Measuring success (KPIs)

How we will know the app is doing its two jobs: **helping a family control spending** and **teaching kids about money**. Everything here is provisional. With one family using the app today, treat the numbers as a conversation starter, not a score. The queries that produce them are in [kpi-queries.sql](kpi-queries.sql) (read-only, run by hand in the Supabase SQL editor).

### North star

**Weekly engaged families**: families in which at least two different members did something in the app that week (logged an expense, asked for a purchase, moved jar money, or put money into a goal). Two people, not one, because the product is for sharing; a week, because the habit it builds is weekly.

### The metrics

Data today: ✅ the database already holds it, 🟡 partly, 🔴 needs new tracking (see "Gaps" below). Targets are first guesses to revisit after a few months of real use.

| Group | Metric | Why it matters | Data | Provisional target |
|---|---|---|---|---|
| **Onboarding** | Activation: at least 3 expenses and 2 members within 7 days of creating the family | The first week decides whether it sticks | ✅ | 60% |
| | Median time from creating the family to the first expense | A long wait means the first screen is confusing | ✅ | Under 1 day |
| | Sign-up funnel: signed up, confirmed email, reached a family | Shows where people give up, and whether email delivery (#1) is the culprit | ✅ | 80% reach a family |
| | Failed invite-code attempts per person who got in | Join problems were the first real bug report | ✅ | Falling |
| **Engagement** | Weekly engaged families (north star) | See above | ✅ | Rising |
| | Logging consistency: weeks in the last 8 with at least 3 expenses | Tracking only works as a habit | ✅ | 4 or more of 8 |
| | Shared use: families where two or more people logged in the last 30 days | Shared use is the point | ✅ | 70% |
| | Feature adoption: tags, receipts, import, bills, goals, allowance | Shows which features earn their place | ✅ | Track only |
| **Kids' learning** | Child participation: children active in a week, out of all children | Kids are the second job | ✅ | 60% |
| | Voluntary saving: share of jar money a child moved into Save or Give | The clearest sign of learning | ✅ | Rising |
| | Request answer time and share answered within 24 hours | A slow answer teaches nothing | ✅ | Median under 12 hours |
| | Goals reached | Saving with a purpose | ✅ | Track only |
| **Spending control** | Budgeted categories within budget this month | The adult outcome | 🟡 (today's budgets only, no history) | Improving over months |
| | Bills paid on or before the due date | Late fees are avoidable | ✅ | 95% |
| | Month over month change in "Other" and uncategorised spending | Honest categories make the review useful | ✅ | Falling |
| | Monthly review opened | The monthly check-in moment | ✅ (from the day usage events started, query 17) | Once a month |
| **Retention** | Families still active in week 4, and in month 3 | Whether it became a habit | ✅ | 50% in week 4 |
| | Families at risk: were active, quiet for 14 days | A list to reach out to, or to trigger a reminder (#5) | ✅ | Track only |
| **Health** | Share of expenses edited after saving | A high number means entry is error-prone | ✅ | Under 10% |
| | Receipt storage used | Free storage allowance runs out | ✅ | Watch |
| | Errors per week | Problems found before families report them | ✅ Sentry (#18) counts them; a weekly edge function copies the counts into the database (#48), so the snapshot, KPI log and dashboard show them | Near zero |

### Which roadmap item moves which number

| Item | Moves |
|---|---|
| #1 Reliable emails | Sign-up funnel, time to first expense |
| #2 Checklist (done) | Activation, time to first expense |
| #3 Badges (done) | Request answer time |
| #4 Live updates, #5 Email reminders | Request answer time, logging consistency, retention, families at risk |
| #6 Help for kids without email | Child participation |
| #7 Automatic monthly fees | Logging consistency, budget adherence |
| #8 Budgets from history | Budgets within budget, adoption |
| #13 Data export | Retention (trust) |
| #18 Error reporting (done), #48 Sentry counts in the database | Errors per week |

### Gaps in what we can measure

* **Visits are recorded only from usage events onward.** Opening a screen is counted once a day per person and screen (migration 019), so monthly review opened (query 17) and people who only look (query 18) have no history before that day. Looking at a screen without opening a new one, or for how long, is not measured.
* **No history of budgets or deleted rows.** "Within budget" uses today's budgets. Deleting an expense removes it entirely, so mistakes fixed by deleting are invisible.
* **Very small sample.** Until several families use the app, read the counts and each family's story, not the percentages.

### Principles for measuring

* **First-party only.** Counts come from our own database. No advertising or analytics service sees any family's data.
* **Family level, never amounts or names.** Every query returns counts per family or per week. None returns a name, email address or euro amount.
* **Children's data gets extra care.** Keep child-level numbers to counts (active or not), and do not add behaviour tracking of individual children.
* **Keep the queries private.** They read across all families. Save them in the SQL editor; do not turn them into views or functions in the `public` schema, which Supabase exposes through its API.

### Cadence

* **Weekly (about 15 minutes):** north star, activation, sign-up funnel, join friction, request answer time.
* **Monthly:** the rest, then pick one number to improve next month and write the choice in the decisions log.
* **Before any release that changes onboarding:** note activation and time to first expense, then compare a few weeks later.

## 8. Keeping this file honest

* Change a status here in the same change that does the work.
* Add a line to the decisions log when something is decided, including "not now".
* When an item is finished, move its description to section 2 (or section 5 for older work).
