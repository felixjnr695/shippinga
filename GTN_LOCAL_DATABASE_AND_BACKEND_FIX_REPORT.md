# GTN Local Database and Backend Fix Report

Scope: `/home/milikoder/code2/shippinga` only. No sibling projects or repositories were accessed or modified. No secret values are included in this report.

## Root cause

Two independent configuration defects prevented the Express backend from running cleanly against the local MariaDB instance:

1. **Database credential mismatch.** `server/.env` contained the placeholder `DB_PASSWORD=change-me` (copied from `server/.env.example`), but the existing MariaDB account `gtn` was protected by a different password. MariaDB therefore returned `ER_ACCESS_DENIED_ERROR: Access denied for user 'gtn'@'localhost' (using password: YES)` / error 1045. The database itself was healthy and already contained the full GTN schema and data.
2. **Incomplete session secret.** `server/.env` contained the 31-character placeholder `SESSION_SECRET=replace-with-48-byte-random-hex`. `server/src/config.ts` warns when `session.secret.length < 32`, which is why startup reported that `SESSION_SECRET` must be at least 32 characters.

The database host/port had already been corrected in `server/.env` to `127.0.0.1:3307`, matching the running instance.

## Files changed

| File | Change |
| --- | --- |
| `server/.env` | Local-only, Git-ignored. Replaced the placeholder DB password with a newly generated strong password and replaced the placeholder session secret with a generated 96-character secret. File permissions tightened to `0600`. Not committed. |
| `server/.env.example` | Added safe comments documenting the standard `3306` port versus this project's isolated `3307` instance, and that configured credentials must match an existing database account. Placeholders remain non-secret. |
| `GTN_LOCAL_DATABASE_AND_BACKEND_FIX_REPORT.md` | This report. |

No source files, migrations, database files, or runtime artifacts were committed. `server/.env` and `server/dist/` are confirmed Git-ignored.

## Database configuration confirmed

- MariaDB version: `11.4.5-MariaDB`, running from `/tmp/opencode/mariadb/mariadb-11.4.5-linux-systemd-x86_64`.
- Data directory: `/tmp/opencode/mariadb/data`.
- Network listener: `127.0.0.1:3307` only.
- Unix socket: `/tmp/opencode/mariadb/run/mysql.sock`.
- Databases: `gtn`, plus system schemas (`mysql`, `information_schema`, `performance_schema`, `sys`).
- Application database: `gtn` (21 tables).
- Migration state: `001_init`, `002_seed`, `003_shipment_details` all applied.
- Existing data was preserved. Representative row counts at verification time: `users=1`, `customers=10`, `shipments=7`, `sessions=19`.
- Application config actually reads `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, optional `DATABASE_URL`, and `DB_CONNECTION_LIMIT` (`server/src/config.ts`). `server/.env` resolves to host `127.0.0.1`, port `3307`, user `gtn`, database `gtn`.

## Authentication repair performed

- Confirmed via an appropriately privileged local administrative connection over the MariaDB Unix socket that the `gtn` account existed for both `localhost` and `127.0.0.1`, used `mysql_native_password`, had a password set, and held privileges scoped to the `gtn` database.
- Confirmed the configured application credential did not authenticate over either TCP or the local socket (error 1045).
- Because the existing password is stored only as a one-way hash and the configured value was the unsafe `change-me` placeholder, the password could not be reconciled by reading the old value. A **deliberate credential rotation** was performed instead:
  - Generated a new random local-development password (not printed anywhere).
  - Applied it to both `'gtn'@'localhost'` and `'gtn'@'127.0.0.1'` with `ALTER USER`.
  - Stored the new value only in the Git-ignored `server/.env`, with permissions `0600`.
  - Did not recreate the user in a way that changes ownership, did not drop databases/tables, did not touch the existing data directory, and did not reset any application user passwords.
- Existing grants remained scoped to `gtn.*`; no global privileges were added.
- Re-verified authentication over both TCP (`127.0.0.1:3307`) and the Unix socket using the updated configured credentials: both returned `AUTH_OK`.

## Migrations and verification results

- `npm run migrate` (project migration runner `server/src/db/migrate.ts up`): **Database is up to date.** No new migrations were required; all three existing migrations were already recorded.
- `npm run typecheck`: **passed** (`tsc --noEmit`, exit 0).
- `npm run build`: **passed** (`tsc`, exit 0).
- `npm test`: no test files exist in `server/`; Vitest exits 1 with `No test files found`. This is the absence of a test suite, not a test failure.
- Database availability check: `SELECT 1` through the application pool succeeded.

## Backend startup and health-check results

Started with the documented development command (`npm run dev`, `tsx watch src/index.ts`) on `127.0.0.1:4000`:

- Startup log: `[api] GTN API listening on http://0.0.0.0:4000 (development)`.
- No `SESSION_SECRET` warning was emitted.
- Session cleanup (`purgeExpiredSessions`) initialized without error, confirming the `sessions` table is present and accessible.
- `GET /api/public/health` → **HTTP 200** `{"ok":true,"status":"ok","db":"ok",...}`.
- `GET /api/auth/csrf` → **HTTP 200** with CSRF token and anonymous state, exercising the session middleware.
- `GET /api/public/map-config` → **HTTP 200**, exercising the `system_settings` table via the configured credentials.
- `GET /api/public/tracking/GTN-NOTREAL123` → **HTTP 404** with a safe not-found payload, exercising the `shipments` table.
- Server shut down cleanly on `SIGTERM`, and port 4000 was released.

## Session secret resolution

- Replaced the 31-character placeholder in `server/.env` with a cryptographically generated 96-character secret (`crypto.randomBytes(48).toString('hex')` equivalent).
- The value exists only in the Git-ignored `server/.env`; nothing was written to source, documentation, screenshots, or Git.
- `server/.env.example` continues to provide only the generation command and a non-secret placeholder.

## Data persistence risks

**High risk, not remediated (requires user approval):**

- `/tmp` is mounted as **tmpfs** (`/tmp tmpfs ... 1.9G`). The MariaDB data directory `/tmp/opencode/mariadb/data` (about 158 MB) is therefore RAM-backed and will be **lost when WSL/the machine restarts**, and is also subject to cleanup of `/tmp`.
- At verification time tmpfs was effectively full: about **1.9 GB used of 1.9 GB, roughly 9.7 MB free**. This can cause MariaDB write/DDL failures and should be resolved before further use. The data directory alone is not the cause; the extracted MariaDB distribution, the 349 MB archive, and other `/tmp/opencode` artifacts consume the rest.

Safe, non-destructive migration plan (not executed, because moving data is a separate destructive-risk operation):

1. Stop the backend so no connections are active.
2. Gracefully shut down MariaDB (`mariadb-admin --socket=/tmp/opencode/mariadb/run/mysql.sock shutdown`) rather than copying a live data directory.
3. Copy the stopped data directory to a persistent ext4 location under `/home` or `/var/lib`, or take a logical backup with `mariadb-dump --all-databases` / `mariadb-backup` while the server is stopped.
4. Restart `mariadbd` with `--datadir=<persistent path>` (and the same socket/port), then verify `SELECT 1`, the `gtn` schema, and application login.
5. Free space in `/tmp` only after the persistent copy is verified.
6. Update any external launch script to point at the persistent data directory. No repository files need to change for this.

## Remaining blockers

- None for local backend startup: the backend now connects, migrates, starts, and serves health checks successfully.
- The tmpfs persistence/capacity issue above remains an environment-level risk and is intentionally not modified without explicit approval.
- `server/` has no automated test files, so `npm test` cannot validate behavior beyond exiting with `No test files found`.
