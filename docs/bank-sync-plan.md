# Bank sync plan (La Banque Postale and Fortuneo)

Status: **plan only, nothing built.** Written 2026-12-03. Replaces manual CSV import only if the spike below says go; the CSV import stays either way.

## Why an aggregator

French banks give API access under PSD2 (the STET standard) only to regulated providers (an AISP authorised by the ACPR). La Banque Postale's own developer portal asks for an AISP authorisation and an eIDAS QWAC certificate, so a family app cannot call it directly. Becoming an AISP is not realistic (registration, professional liability insurance, security obligations). So: use an aggregator that already holds the licence.

## Chosen route to try: Enable Banking, restricted mode

* Free for personal use of your own accounts. Production applications start "Inactive"; linking an account activates them in restricted mode, which can only read the accounts linked to the application.
* Covers La Banque Postale (listed in its France docs; browser redirect login with a 10-digit identification code, no app switching).
* Fortuneo (Crédit Mutuel Arkéa): added in an August 2023 changelog, **not yet confirmed in the live bank list**. No official Fortuneo API documentation was found.
* Not chosen: GoCardless Bank Account Data (new sign-ups reported closed, unconfirmed), commercial aggregators (contracts, per-account pricing).

Facts still to confirm from Enable Banking's own docs (the docs host was not reachable from the build session): sign-up steps, how the application key works, the redirect URL rules, limits on linked accounts, how many days of history each bank gives, and how long a consent lasts.

## Step 1: set up (about 20 minutes, mostly the owner)

1. Create an Enable Banking developer account with a private email.
2. In the Control Panel create a **production** application (sandbox has no real banks).
3. Register one redirect URL on an address the family controls, for example `https://<app>/bank-callback`.
4. Keep any private key out of chat and out of the repository. It goes into a Supabase Edge Function secret.
5. Link the two bank accounts in the Control Panel (the bank logins are done by the account owner). Check Fortuneo is in the live bank list first. If it is not, stop and look at Powens or Fintecture for that bank.

## Step 2: spike (about half a day, after step 1)

A throwaway Supabase Edge Function that starts the authorisation, handles the return, fetches about a month of transactions from each bank, and reports only **field names and shapes**, not amounts or descriptions. Questions it must answer:

* How far back does history go (La Banque Postale may allow only 90 days)?
* What do the descriptions look like, and do the existing classification rules handle them?
* Does each transaction carry a stable id, so duplicates can be detected?
* How long does a consent last, and what does re-connecting involve?

Output: sample shapes and a go or no-go.

## Step 3: if go (about 2 to 3 days)

Connect flow in Settings, an Edge Function that syncs into the existing **import review screen** (nothing is added without the parent ticking it), de-duplication by transaction id plus the current date-and-amount check, a "reconnect" reminder per bank (strong authentication repeats about every 90 to 180 days, per bank), and tests. The bank credentials never reach the app; only the consent token is stored, as a secret.

## Risks

| Risk | Result |
|---|---|
| Fortuneo missing from the live list | Spike La Banque Postale alone, then another aggregator for Fortuneo |
| History shorter than a month | Fine for ongoing sync; keep CSV import for a first backfill |
| Restricted mode caps linked accounts | Link only the accounts the family uses |
| Messy descriptions | Tune rules after seeing real data; the review screen stays |
| Restricted mode is personal use only | Fine for one family; not for offering the app to others |

## Decisions still open

1. Allow the build session to read Enable Banking's docs (network allowance), before step 1.
2. Owner creates the account and links the banks (step 1), then the spike is built.
