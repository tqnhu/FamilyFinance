# FamilyFinance architecture

A shared family expense and savings tracker for parents and kids. This document describes what is built today:
how the pieces talk to each other, the API surface, the database, the security model and the use cases.

## 1. The big picture

There is **no custom backend server**. The app is a static single-page web app (an installable PWA) that talks directly
to a managed Supabase project. All business rules that involve money or permissions live **inside the database**
(row-level security and SQL functions), so the browser is never trusted to enforce them.

```mermaid
flowchart LR
  subgraph Device["Phone or browser (installable PWA)"]
    UI["React 19 + React Router<br/>pages and components"]
    LIB["Pure logic in the browser<br/>CSV parsing, photo resize, goal estimates,<br/>review maths, tag periods"]
    SDK["supabase-js client"]
    SW["Service worker<br/>caches the app shell only"]
  end
  subgraph Vercel["Vercel (hosting)"]
    STATIC["Static files: HTML, JS, CSS<br/>every address serves index.html"]
  end
  subgraph Supabase["Supabase project"]
    AUTH["Auth<br/>email + password, JWT"]
    REST["PostgREST API<br/>/rest/v1 tables and /rpc functions"]
    STORE["Storage API<br/>private bucket: receipts"]
    PG[("Postgres<br/>13 tables, 2 views<br/>row-level security, 25 callable functions, 1 trigger")]
    MAIL["Email sender<br/>sign-up confirmation"]
    EDGE["Edge functions<br/>suggest-categories (AI help)<br/>sentry-errors (weekly KPI)"]
    CRON["pg_cron, pg_net, Vault<br/>weekly jobs"]
    OPS[("ops schema, private<br/>kpi_snapshots, sentry_weekly")]
  end
  subgraph Outside["Other services"]
    SENTRY["Sentry<br/>error reports and weekly counts"]
    GEMINI["Google Gemini<br/>optional AI help"]
  end
  UI --> LIB
  UI --> SDK
  STATIC -- "downloaded once, then cached" --> SW
  SDK -- "HTTPS, bearer JWT" --> REST
  SDK -- "HTTPS, bearer JWT" --> STORE
  SDK -- "HTTPS" --> AUTH
  REST --> PG
  STORE -- "policies read the expenses table" --> PG
  AUTH --> PG
  AUTH --> MAIL
  LIB -- "scrubbed error reports only" --> SENTRY
  SENTRY -. "Vercel integration: DSN and project settings as build variables" .-> STATIC
  SDK -- "AI help, parents only" --> EDGE
  EDGE --> GEMINI
  CRON -- "Monday 04:30 UTC" --> EDGE
  EDGE -- "read-only token, counts only" --> SENTRY
  EDGE -- "direct database connection" --> OPS
  CRON -- "Monday 05:00 UTC snapshot" --> OPS
  OPS -.- PG
```

**How the parts communicate**

| From | To | How | Notes |
|---|---|---|---|
| Browser | Vercel | HTTPS GET of static files | Only the app itself. No data passes through Vercel. |
| Browser | Supabase Auth | HTTPS (`signUp`, `signInWithPassword`, `resetPasswordForEmail`, `updateUser`, `getSession`, `signOut`) | Returns a JWT that the client stores and refreshes automatically. |
| Browser | Supabase REST | HTTPS with the JWT. Reads and simple writes on tables, plus `POST /rpc/<function>` | Row-level security decides what each person sees and changes. |
| Browser | Supabase Storage | HTTPS: `upload`, `createSignedUrl`, `remove` | Receipt photos only. Links to a photo expire after 10 minutes. |
| Supabase | Email | SMTP, handled by Supabase | Sign-up confirmation. |
| Sentry | Vercel (build) | The Sentry integration in Vercel writes environment variables into the project (`SENTRY_DSN`, `SENTRY_ORG`, `SENTRY_PROJECT`, `SENTRY_PUBLIC_KEY`, `SENTRY_AUTH_TOKEN`, and log-drain and trace addresses) | Only `SENTRY_DSN` is used, read by `vite.config.ts` at build time and baked into the app (`VITE_SENTRY_DSN` wins if both are set). The other values are unused; the token would be needed to upload source maps. Vercel is not in the path of an error report. |
| Browser | Sentry | HTTPS, only when a DSN was set at build time | Failures, after `lib/errorScrub.ts` removed names, notes, amounts, emails and the signed-in user. |
| Browser | Edge function `suggest-categories` | `supabase.functions.invoke`, with the JWT | Optional AI help for unsure bank rows; parents only, limits enforced by the database. Calls Google Gemini. |
| Database (pg_cron, pg_net) | Edge function `sentry-errors` | HTTPS POST with a shared secret, every Monday 04:30 UTC | Address and secret are kept in Supabase Vault. See "Weekly KPIs and errors per week" in section 5. |
| Edge function `sentry-errors` | Sentry API | HTTPS with a read-only token | Reads counts of errors and new problems per week. No error text, user or address is read. |
| Edge function `sentry-errors` | Postgres | Direct connection (`SUPABASE_DB_URL`) | The private `ops` schema is not exposed through the API, so the function connects to the database itself. |

Things the app deliberately does **not** do today: no realtime subscriptions, no push or email notifications from the app,
no webhooks, no offline data. The only server-side code is two Supabase edge functions, and the only scheduled work is two
weekly jobs inside the database (the Sentry sync and the KPI snapshot, both for measuring the app, never for families). Every screen loads its data when opened and
reloads after the person changes something. The tab-bar counts refresh on navigation, when the app returns to the front, and right after
an action that changes them. Weekly allowances are paid lazily: the first person who opens the Jars screen after a
payday triggers `settle_allowance()`.

Build-time configuration is two public values, `VITE_SUPABASE_URL` and the publishable (anon) key. They are safe in the
browser because every table is protected by row-level security. The service-role key is never used.

Optionally a third, `VITE_SENTRY_DSN` (Sentry's public address; the build also accepts `SENTRY_DSN`, which the Vercel Sentry integration provides): when set, failures are reported through `lib/errorReport.ts` after `lib/errorScrub.ts` removes anything personal; when empty, nothing is sent and Sentry is not even in the download. Screens are wrapped in `components/ErrorBoundary.tsx`, with the whole app wrapped once more; a screen that breaks shows a calm fallback with a reference code that is also sent to Sentry.

Server-side secrets never reach the browser or the repository: the edge functions read theirs from Supabase's secrets (`GEMINI_API_KEY`; `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT`, `SENTRY_SYNC_SECRET`, optional `SENTRY_API_BASE`), and the database job reads the function's address and shared secret from Vault.

## 2. The API

Supabase generates the REST API from the database. The app uses three kinds of call.

### 2.1 Table access (PostgREST)

| Table or view | Who reads | Who writes, and how |
|---|---|---|
| `families` | members of the family (invite codes hidden) | `create_family()` only |
| `members` | the whole family | `create_family()`, `join_family()`, `set_username()` |
| `categories` | the whole family | parents, directly |
| `expenses` | parents: all; children: their own | add: anyone, own rows. Edit and delete: children own, parents any. Bill payments are not editable directly. |
| `tags` | the whole family | any member can create; parents rename, archive, delete |
| `classification_rules` | the whole family (children get suggestions too) | parents only, directly; at most 300 per family |
| `bills` | parents only | parents, directly |
| `bill_payments` | parents only | `mark_bill_paid()`, `unmark_bill_paid()` only |
| `allowances`, `jar_entries`, `purchase_requests` | parents: all; children: their own | functions only (no direct writes) |
| `jar_balances` (view) | same as `jar_entries` | read-only |
| `goals`, `goal_contributions`, `goal_totals` (view) | the whole family | functions only |
| `join_attempts` | nobody | functions only (rate limit for invite codes) |

### 2.2 Database functions called as `POST /rest/v1/rpc/<name>` (25)

| Area | Function | What it does |
|---|---|---|
| Family and identity | `create_family`, `join_family` | Make a family (caller becomes a parent, default categories seeded). Join with a parent or kid code. |
| | `set_my_name`, `rename_family`, `rotate_invite_codes` | Change your own display name. A parent renames the family or replaces both invite codes (for example after one was shared by mistake). |
| | `family_codes` | Parents read the two invite codes. |
| | `set_username`, `email_for_username` | Choose a username. Look up the email for a username at sign-in (callable before signing in). |
| Kids' money | `set_allowance`, `add_money` | Parents set the weekly allowance, split and savings match. Parents add or remove money in a jar. |
| | `move_money` | Move money between jars. A child can only move from Spend into Save or Give. Savings moves earn the parents' match. |
| | `request_purchase`, `cancel_request`, `decide_purchase` | A child asks to buy something. A parent approves or declines. Approval spends from the jar. |
| | `settle_allowance` | Pays any allowance that is due, one payment per missed week, never twice. |
| | `child_stats` | Saving streak and badges for one child. |
| Family goals | `create_goal`, `contribute_cash`, `contribute_from_save`, `cancel_goal` | Parents create goals and add cash. A child gives from their Save jar. Cancelling refunds the jars. |
| Bills | `mark_bill_paid`, `unmark_bill_paid` | Paying a due date creates a normal expense and a payment record. Undo removes both. |
| Reports | `year_summary`, `tag_totals`, `tag_months` | Totals added up in the database, so a long history never hits the row limit of a plain query. Parents only. |

Not callable from the app: internal helpers (`lock_child`, `jar_balance`, `pending_total`, `assert_my_child`,
`goal_raised`, `check_goal_reached`, `normalize_code`, `family_has_data`), the policy helpers `my_family()` and
`is_parent()`, and the trigger `stamp_expense_edit`.

### 2.3 Auth and Storage

* Auth: `signUp`, `signInWithPassword`, `resetPasswordForEmail` (forgot password), `updateUser` (choose or change a password),
  `getSession`, `onAuthStateChange`, `signOut` (this device or all devices). Following the link in a reset email signs the person in
  briefly and the app shows a "Choose a new password" screen before anything else.
   Sign-in accepts an email or a username
  (the username is turned into an email by `email_for_username` first).
* Storage: bucket `receipts` (private, JPEG only, 3 MB limit). Files live at `<family id>/<expense id>/<random>.jpg`.

## 3. The database

One Postgres database shared by all families. Families are kept apart by row-level security, not by separate databases.

```mermaid
erDiagram
  FAMILIES ||--o{ MEMBERS : has
  FAMILIES ||--o{ CATEGORIES : has
  FAMILIES ||--o{ TAGS : has
  FAMILIES ||--o{ CLASSIFICATION_RULES : has
  CATEGORIES ||--o{ CLASSIFICATION_RULES : "puts expenses in"
  FAMILIES ||--o{ EXPENSES : has
  FAMILIES ||--o{ BILLS : has
  FAMILIES ||--o{ GOALS : has
  MEMBERS ||--o{ EXPENSES : "spent by"
  CATEGORIES ||--o{ EXPENSES : files
  TAGS ||--o{ EXPENSES : labels
  BILLS ||--o{ EXPENSES : "payment creates"
  BILLS ||--o{ BILL_PAYMENTS : "due dates paid"
  EXPENSES ||--o| BILL_PAYMENTS : "is the"
  CATEGORIES ||--o{ BILLS : "default category"
  TAGS ||--o{ BILLS : "default tag"
  MEMBERS ||--o| ALLOWANCES : "child has"
  MEMBERS ||--o{ JAR_ENTRIES : "child ledger"
  MEMBERS ||--o{ PURCHASE_REQUESTS : "child asks"
  GOALS ||--o{ GOAL_CONTRIBUTIONS : receives
  MEMBERS ||--o{ GOAL_CONTRIBUTIONS : gives

  FAMILIES { uuid id PK
    text name
    text parent_code
    text kid_code }
  MEMBERS { uuid user_id PK
    uuid family_id FK
    text display_name
    text role
    text username }
  CATEGORIES { uuid id PK
    text name
    int budget_cents
    bool archived }
  EXPENSES { uuid id PK
    uuid member_id FK
    uuid category_id FK
    uuid bill_id FK
    int amount_cents
    date spent_on
    text note
    bool monthly_fee
    bool annual_fee
    text receipt_path
    uuid import_batch
    timestamptz edited_at }
  TAGS { uuid id PK
    text name
    bool archived }
  CLASSIFICATION_RULES { uuid id PK
    text pattern
    int min_cents
    int max_cents
    bool annual_fee
    text status }
  BILLS { uuid id PK
    text name
    int amount_cents
    int times_per_year
    int due_month
    int due_day }
  BILL_PAYMENTS { uuid id PK
    date due_on
    uuid expense_id FK }
  ALLOWANCES { uuid child_id PK
    int weekly_cents
    int spend_pct
    int save_pct
    int give_pct
    int match_pct
    date next_pay_on }
  JAR_ENTRIES { uuid id PK
    uuid child_id FK
    text jar
    int amount_cents
    text kind }
  PURCHASE_REQUESTS { uuid id PK
    uuid child_id FK
    text jar
    text item
    int amount_cents
    text status }
  GOALS { uuid id PK
    text name
    int target_cents
    date deadline
    text status }
  GOAL_CONTRIBUTIONS { uuid id PK
    uuid goal_id FK
    uuid member_id FK
    int amount_cents
    text source }
  JOIN_ATTEMPTS { uuid user_id FK
    timestamptz attempted_at }
```

`join_attempts` is keyed by the sign-in account (not shown as a link above) and only the join function touches it.

Also: view `jar_balances` (sum of `jar_entries` per child and jar), view `goal_totals` (sum per goal), and `storage.objects`
(receipt photos, tied to an expense by the path).

**Design rules that matter**

* **Money is whole cents** in integer columns, in euros. Nothing is stored as a decimal.
* **Kids' money is an append-only ledger** (`jar_entries`). A balance is the sum of its entries. Nobody can write the ledger
  directly, so a balance can never be edited, only added to by a function that has already checked the rules.
* **Locking.** Functions that spend money lock the child's row first, so two taps at once cannot spend the same money twice.
* **Bill payments are expenses.** Marking a bill paid inserts a normal expense (flagged with `bill_id`) plus a `bill_payments`
  row. `monthly_fee` is a snapshot taken at payment time: payments of a monthly bill count as everyday spending, payments of
  yearly, half-yearly and quarterly bills are kept apart. Changing a bill later never rewrites past months, with one exception: changing a bill from monthly to yearly removes all its recorded payments (a trigger on `bills`, migration 020, in the same transaction; the app warns and asks first). Any other change of frequency leaves them.
* **Deleting a bill** (migration 022): `delete_bill(bill, keep_payments)` removes a bill in one transaction. Its payments are expenses that point at it, so a plain delete is refused. Keeping them turns each into an ordinary expense (a monthly bill's stays everyday spending, any other becomes an annual fee, so past totals do not move); not keeping them deletes them with the bill.
* **Subcategories** (migration 021): `subcategories(family_id, category_id, name, budget_cents, archived)`, one level under a category. Expenses, bills and classification rules get an optional `subcategory_id`; a trigger requires it to belong to the row's category and clears it when the category changes. Triggers also keep the budgets honest: the active subcategory budgets of a category can never add up to more than the category's budget, and the category budget cannot drop below them. Archiving frees the budget and keeps the history. `year_summary` and `year_summary_by_tag` also return `subcategory_id`. Home totals, category budgets and tags are unchanged.
* **Up to 5 tags per expense**, in the join table `expense_tags(expense_id, tag_id)` (a trigger enforces the limit; RLS follows the expense). An expense counts in full under each of its tags, so tag totals can add up to more than total spending; a filter over several tags keeps only expenses that have ALL the chosen tags (`year_summary_by_tag`, `tags_total`, `expenses_with_tags`; "No tag" stands alone). Bill payments get the bill's tag from `mark_bill_paid`. The app asks for `*, expense_tags(tag_id)` and turns it into `tag_ids`.
* **Edits are stamped.** A trigger records who changed an expense's amount, category, note or date, and when. Clients cannot
  write that stamp.
* **A private `ops` schema for measuring the app** (migrations 025 and 026). It holds `kpi_snapshots` (one JSON row of counts per week, taken by `ops.take_kpi_snapshot()`) and `sentry_weekly` (errors and new problems per week, saved by `ops.record_sentry_week()`). The API does not expose the schema, its tables have row-level security with no policy, and anon and signed-in roles have no rights on it, so only the database owner and the service connection can read or run anything there. It holds counts and percentages only: no names, emails, amounts or error text. `ops.sync_sentry()` starts the Sentry sync; it does nothing until the Vault secrets exist.

## 4. Security model

There are two roles, **parent** and **child**, stored on the member row. Rules are enforced by Postgres, not by the screens.

| Mechanism | What it enforces |
|---|---|
| Row-level security on every table | Families are isolated. A child sees only their own expenses, ledger and requests. Bills are parents-only. |
| Column-level grants | Clients can write only the columns meant for them. Nobody can set `bill_id`, `monthly_fee`, `edited_by`, `edited_at`, `family_id` or `member_id` after creation. Invite codes cannot be read directly. |
| `SECURITY DEFINER` functions | All money movement, approvals, goals and bills go through functions that check the caller's role, the family, and balances before changing anything. |
| Invite codes | 12 characters (48 bits) from a secure generator, matched ignoring case, spaces and dashes. 30 well-formed wrong guesses per hour per account, checked before the code is looked up. |
| Storage policies | A receipt photo is readable and writable only by someone who may see its expense. The bucket is private and links expire. |
| Function permissions | Signed-out visitors can call exactly one function (`email_for_username`, needed to sign in with a username). Every other function, including the helpers used by the row rules, requires a signed-in account. Every `SECURITY DEFINER` function has a fixed `search_path`. Checked against Supabase's security advisor. |
| Private `ops` schema | The weekly KPI numbers and Sentry counts sit in a schema the API does not expose, with no access for signed-out or signed-in people. Functions there are not executable by them. |
| Edge function secrets | `sentry-errors` has no user sign-in; it is deployed with JWT verification off and checks a long shared secret itself (compared in constant time). Without the right `x-sync-secret` header it answers 401 and does nothing. Its Sentry token has read scopes only. |
| Browser security headers | `app/vercel.json` sends a Content-Security-Policy on every page: scripts only from the app itself, no framing (`frame-ancestors 'none'`, plus `X-Frame-Options: DENY`), connections only to the app, Supabase and Sentry, no plug-ins, no `<base>` or form hijacking. Also `nosniff`, a strict referrer policy and a Permissions-Policy. Styles still allow inline because React sets style attributes. If a new outside host is ever needed (fonts, analytics), add it to the policy or the browser blocks it. |
| Google sign-in | Handled entirely by Supabase Auth (the Google client secret lives only in the Supabase dashboard). The browser only starts the redirect (`signInWithOAuth`) and Supabase finds the session in the address on return. The CSP needs no extra host, because it is a full-page navigation, not a request. |
| Apple Pay quick-add link | The link (`/#add=1&amount=…&note=…`, ROADMAP #53; the part after `#` never reaches a server, and the older `?` form still works) is untrusted input, so it only fills in the Add expense form and never saves. The amount goes through the strict `parseEuro` (unclear ones are refused), the note loses control and direction-changing characters and is cut to 80 characters, and the parts are removed from the address once read. Signed out, the values are kept in `localStorage` for 30 minutes and used once. Logic in `lib/quickAdd.ts`. |
| Public values only in the browser | The anon key is public by design. The service-role key is not used anywhere. |

## 5. Key flows

**Joining a family**

```mermaid
sequenceDiagram
  actor P as Person
  participant A as App
  participant Au as Supabase Auth
  participant R as PostgREST
  participant D as Postgres
  P->>A: email, password
  A->>Au: signUp
  Au-->>P: confirmation email
  P->>A: confirms, signs in
  A->>Au: signInWithPassword
  Au-->>A: JWT
  P->>A: name and invite code
  A->>R: POST /rpc/join_family (code, name)
  R->>D: join_family()
  D->>D: clean the code, check the retry limit, find the family
  D->>D: role = parent or child, depending on which code matched
  D-->>A: parent or child
  A->>A: load the member row, ask for a username
```

**Adding an expense with a receipt photo**

```mermaid
sequenceDiagram
  actor P as Person
  participant A as App
  participant R as PostgREST
  participant S as Storage
  P->>A: amount, category, tag, photo
  A->>A: shrink photo to 1600 px JPEG
  A->>R: insert expense (client-chosen id)
  R-->>A: ok (row-level security checks category and tag belong to the family)
  A->>S: upload family/expense/file.jpg
  S-->>A: ok (policy checks the expense is yours)
  A->>R: update receipt_path
  A->>A: reload the list
```

**A child asks to buy something, a parent approves**

```mermaid
sequenceDiagram
  actor K as Child
  actor P as Parent
  participant A as App
  participant D as Postgres functions
  K->>A: item, price, jar
  A->>D: request_purchase()
  D->>D: lock child, check balance minus pending requests
  D-->>A: request saved, status pending
  P->>A: opens Jars
  A->>D: settle_allowance(), then reads requests
  P->>A: Approve
  A->>D: decide_purchase(approve)
  D->>D: lock child, recheck balance, add a negative ledger entry
  D-->>A: status approved
```

**Paying a bill, and how it reaches the reports**

```mermaid
sequenceDiagram
  actor P as Parent
  participant A as App
  participant D as Postgres functions
  P->>A: Mark paid (amount, date)
  A->>D: mark_bill_paid(bill, due date, amount, paid date)
  D->>D: check it is a real due date and not already paid
  D->>D: insert expense (category, tag, monthly_fee copied from the bill)
  D->>D: insert bill_payment
  D-->>A: expense id
  Note over A,D: Monthly fees now count in Home, the Month tab and category pages.<br/>Yearly bills count in the Year view and tag totals.
```

**Weekly KPIs and errors per week** (migrations 025 and 026, `docs/kpi-weekly.md`) measure the app without any third-party analytics. Each Monday, in order:

```mermaid
sequenceDiagram
  autonumber
  participant C as pg_cron (database)
  participant E as Edge function sentry-errors
  participant S as Sentry API
  participant O as ops schema (private)
  participant T as Claude weekly task
  participant R as GitHub repo and KPI dashboard
  C->>E: 04:30 UTC, ops.sync_sentry() posts with the shared secret (pg_net, Vault)
  E->>S: errors and new problems for the last 8 complete weeks (read-only token)
  S-->>E: counts
  E->>O: ops.record_sentry_week() for each week (direct connection)
  C->>O: 05:00 UTC, ops.take_kpi_snapshot() runs the 19 queries into one row
  T->>O: 06:00 UTC, reads all snapshots (Supabase connector)
  T->>R: new section in docs/kpi-log.md pushed to main, data files uploaded to the dashboard
```

The 19 queries are in `docs/kpi-queries.sql`; query 19 reads the Sentry counts. `supabase/tools/kpi-snapshot-gen.cjs` turns the queries into the snapshot function and `supabase/tools/kpi-data.cjs` turns snapshots into the dashboard files and the log section (one history point per day, plus the hand-run 3 December reading in `kpi-baseline.json`). The dashboard is a private artifact with tiles grouped like the metrics in the roadmap (north star, onboarding, engagement, kids, spending, retention, health) and small trend charts. If the Claude task fails, nothing is lost: the snapshots stay in the database and the next run catches up.

**Suggesting categories** (`lib/classify.ts`) runs in the browser. In order: (1) the family's own rules (`classification_rules`: text to look for, optional amount range, category, tag, annual-fee flag; the most specific rule wins; `off` and `dismissed` rules are skipped); (2) the family's own latest 1,000 categorised notes, turned into a word index and scored; (3) a built-in European shop list matched against the family's category names. It returns a category, a confidence (high = pre-selected, medium = offered), a one-line reason and, for a rule, its tag and annual-fee flag. It is used when adding an expense and in the bank import. A parent who changes a suggestion can choose Remember (one rule per shop), and Plan → Rules lists patterns the family keeps repeating so a parent can turn them into rules. Nothing is sent to a third party.

**CSV bank import** is entirely client-side until the last step: the file is read and parsed in the browser (never
uploaded), columns, dates, signs and categories are suggested locally, duplicates are checked against existing expenses,
and then the chosen rows are inserted in batches of 200 with one `import_batch` id so the whole import can be undone.
Each row can be marked as an **annual fee** (ticked automatically when the description says "annual", "yearly" or "jaarlijks"): the row is sent with
`annual_fee = true` and is then kept apart from everyday spending exactly like a yearly bill payment. The same checkbox is on the expense form.

## 6. The web app

* React 19, React Router, Vite, TypeScript, `supabase-js`, `papaparse` (CSV). No global state library: each screen loads
  its data with small hooks, and `AuthProvider` holds the signed-in person.
* Routes: `/` Home, `/jars`, `/goals`, `/review` (parents, and the category detail for everyone), `/plan` (parents), `/settings` (profile and family settings, for everyone; opened from the name at the top left).
* Business logic that does not need trust lives in plain, unit-tested modules: CSV parsing and category suggestions
  (`csv.ts`), photo resizing, goal estimates, the month comparison, tag periods and totals, category previews.
* Installable PWA (service worker caches the app shell). Data always needs a connection.
* Hosting: Vercel serves the static build. Updates deploy on every push to `main`.

## 7. Use cases

| # | Use case | Who | Screen | Calls |
|---|---|---|---|---|
| 1 | Create an account, sign in with email or username | everyone | Login | Auth, `email_for_username`, `set_username` |
| 2 | Start a family and invite parents or kids with a code; copy a ready-made invitation; replace the codes | parent | Setup, Settings → Family | `create_family`, `family_codes`, `rotate_invite_codes` |
| 3 | Join a family with a code | everyone | Setup | `join_family` |
| 3c | See a "Get started" checklist on Home (hideable, worked out from the family's own data) | everyone | Home | `expenses`, `members`, `allowances`, `bills`, `categories` (counts only) |
| 3d | See counts on the tab bar: requests waiting, bills due, answers not yet seen | everyone | Tab bar | `purchase_requests`, `bills`, `bill_payments` |
| 3a | Reset a forgotten password by email, or change it when signed in; sign out of all devices | everyone | Login, Settings → My profile | Auth |
| 3b | See and edit your own profile (name, username); see who is in the family; rename the family | everyone (rename: parents) | Settings | `set_my_name`, `set_username`, `rename_family`, `members` |
| 4 | Log, edit, delete an expense (category, note, date) | everyone, own rows (parents: any) | Home | `expenses` |
| 5 | Attach a receipt photo | everyone | expense form | Storage, `expenses.receipt_path` |
| 6 | Tag expenses; tag many at once; filter by tag | everyone (filter and bulk on Home) | expense form, Home | `tags`, `expenses` |
| 7 | Set monthly budgets per category; add, rename, archive categories | parent | Plan → Budgets | `categories` |
| 8 | See spending against budgets by month, with warnings from 80% | parent | Home | `expenses`, `categories` |
| 9 | Hover a category for its 3 latest, click for all its expenses | everyone | Home → Review | `expenses` |
| 10 | See where a month's money went (pie or bars; flow on wide screens, opening up the tags of a picked category), compared with the month before, with each category's budget hint; browse earlier months | parent | Review → Month | `expenses`, `categories` |
| 11 | See the year by month and by category (pie or bars), how the mix changed, and goal progress | parent | Review → Year | `year_summary`, `goals` |
| 12 | Add up spending by tag for a month, a year or all time | parent | Review → Tags | `tag_totals`, `tag_months` |
| 13 | Track yearly, half-yearly, quarterly and monthly bills; mark paid; see which are coming up (highlighted by urgency); get reminders | parent | Plan → Bills, Home | `bills`, `mark_bill_paid`, `unmark_bill_paid` |
| 14 | Import a bank CSV with suggested categories; undo an import; mark rows as annual fees | parent | Plan → Import | `expenses` (batched) |
| 14c | Tidy up Other: move past expenses out of Other with a preview, then undo | parent | Plan → Rules | `expenses` (grouped updates) |
| 14b | Get a category suggested (with the reason) while typing an expense and in the bank import | everyone (import: parent) | expense form, Plan → Import | `expenses` (history) |
| 14a | Mark any expense as an annual fee so it is not counted as monthly spending (and turn it off again) | everyone, own rows (parents: any) | expense form, Plan → Import | `expenses.annual_fee` |
| 15 | Give a child a weekly allowance split into Spend, Save, Give, with an optional savings match | parent | Jars | `set_allowance`, `settle_allowance` |
| 16 | Add or remove a child's money; move money between jars | parent, child (limited) | Jars | `add_money`, `move_money` |
| 17 | A child asks to buy something; a parent approves or declines | child, parent | Jars | `request_purchase`, `cancel_request`, `decide_purchase` |
| 18 | Save towards a shared family goal, see time-to-goal, cancel with refunds | parent, child | Goals | `create_goal`, `contribute_*`, `cancel_goal` |
| 19 | Earn badges and a weekly saving streak | child | Jars | `child_stats` |

## 8. Operations

* **Schema:** `supabase/schema.sql` builds a new project in one go. An existing project upgrades by running
  `supabase/migrations/002` to `026` in order (each is safe to run once). The live project records its migrations under timestamp versions, so migrations are applied by hand or through the Supabase tooling, not with `supabase db push`.
* **Tests:** 562 database checks (`supabase/tests`, run on a scratch Postgres with a stand-in for Supabase's auth and
  storage), 376 unit tests (`app/src/lib`, which also cover the pure logic of both edge functions), and about 1,158 browser checks against a stubbed backend (`app/e2e`). GitHub Actions (`.github/workflows/tests.yml`) runs all three, plus lint (warnings fail it), the type check and the build, on every push.
* **Scheduled work:** pg_cron job `sentry-weekly` (Monday 04:30 UTC), pg_cron job `kpi-weekly` (Monday 05:00 UTC), and a Claude scheduled task (Monday 06:00 UTC) that refreshes the KPI log and dashboard.
* **Error reporting:** Sentry through the Vercel integration (`SENTRY_DSN`, picked up at build time; the integration is managed in Vercel and Sentry, not in this repository). The weekly error counts do not use the integration's token: the `sentry-errors` function has its own read-only token in Supabase. Source maps are not uploaded, so stack traces are minified.
* **Secrets:** none are stored in the repository. The committed `.env` holds only the public URL and publishable key. Edge function secrets are in Supabase, the shared sync secret and function address in Vault.

## 9. Known limits

* Password reset needs the app's address to be allowed under Authentication → URL Configuration in Supabase, and uses Supabase's
  built-in email sender, which has a low hourly limit.
* Anyone can turn a username into that person's email through `email_for_username` (the price of signing in with a username). Fine for a private family app, worth revisiting before opening it to strangers.
* Request and response only: nothing updates live on another person's screen until they reload or act.
* No notifications. Due bills and purchase requests are only visible when someone opens the app.
* Reads of plain lists are capped by Supabase at about 1,000 rows per request (the monthly lists and the Month tab).
  The year and tag reports are not affected because the database adds them up.
* One tag per expense. One family per account. Euro only. English only.
* Monthly fees are recorded when a parent taps Mark paid, not automatically.
* Receipt photos are stored but not read automatically.
* KPIs come from very few families, so read counts rather than percentages. Weekly error counts exist only from the week Sentry was connected (9 December 2026), and only complete weeks are counted.
* The Sentry sync and the KPI refresh depend on secrets and connectors outside the repository (Supabase secrets, Vault, the Claude task's Supabase connector and repository access). If one is missing, the sync quietly does nothing and the KPI log says "not recorded yet".
* A photo can be left behind in storage if an expense is removed some way other than through the app.
