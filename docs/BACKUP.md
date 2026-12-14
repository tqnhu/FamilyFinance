# Database backup (ROADMAP #16)

Every night at about 02:23 UTC, `.github/workflows/backup.yml` runs `supabase/tools/backup.sh`:

1. `pg_dump` copies the `public` schema (all family data) and the `auth` schema (sign-ins) from Supabase.
2. It loads the copy into a throwaway Postgres on the GitHub machine and compares the row count of every table. If anything differs the run fails (red).
3. Only then is the file locked with your **public** key (`age`). The readable copy is deleted when the job ends.
4. The locked file `familyfinance-YYYY-MM-DD.dump.age` is attached to that night's run (GitHub, Actions tab, the run, Artifacts) and kept for **90 days**.

Not covered: receipt photos in Storage, and the Supabase project settings. The copy is kept only on GitHub, so it is gone after 90 days; move the files to a bucket if you want longer.

## One-time setup (you)

1. Make a key pair on your own computer (`age` is a small free tool, `brew install age` on a Mac; version 1.3 or newer makes a post-quantum key starting `age1pq1`, which is fine, the job installs a new enough `age`):
   ```bash
   age-keygen -o familyfinance-backup-key.txt
   ```
   It prints a line starting `Public key: age1...`. Keep `familyfinance-backup-key.txt` (the private key) somewhere safe and **offline**, such as a password manager. Without it a backup cannot be opened; anyone who has it can open every backup.
2. In GitHub, repository **Settings, Secrets and variables, Actions, New repository secret**:
   - `BACKUP_AGE_PUBLIC_KEY`: the `age1...` public key.
   - `BACKUP_DB_URL`: the database address from Supabase (**Connect**, the *Session pooler* string, with your database password filled in). Enter it only there; never paste it in chat or in the code.
3. **Actions, Backup, Run workflow** once, and check it ends green and an artifact appears.

## Restoring

```bash
age -d -i familyfinance-backup-key.txt -o restore.dump familyfinance-2026-12-14.dump.age
pg_restore --no-owner --no-privileges --dbname "<an EMPTY new database>" restore.dump
```

Restore into a new, empty database first and look at it before touching the live project. The `auth` schema is only restorable into a Supabase project; the `public` schema restores anywhere.

## Tested by

`supabase/tests/backup.sh` (run in CI with the database checks): builds a small database, runs the backup, opens the file with the right key, refuses a wrong key and a missing key, restores it again and compares.
