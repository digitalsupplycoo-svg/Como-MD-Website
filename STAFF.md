# COMO MD STAFF

Private employee portal and admin dashboard, added to the public website without changing it.

| Address | What |
| --- | --- |
| `/staff` | Sign in, then the employee's own account page |
| `/staff/admin` | Admin dashboard: Employees, Roles, Activity, Analytics |
| `/staff/reset?token=…` | One-time link to set or reset a password |

Not linked from the public site, `noindex`, and blocked in `robots.txt`.

## How it works

- **Frontend:** `src/staff/*`, loaded only on `/staff` (its own JavaScript chunk; public visitors never download it).
- **API:** two Vercel functions. `api/staff.ts` serves everything under `/api/staff/*`; `api/hit.ts` counts public page visits. Shared code is in `api/_lib/`.
- **Database:** Neon PostgreSQL (Vercel Marketplace). Schema in `db/001_staff.sql`.
- **Sign-in:** email + password, hashed with scrypt. The session is a random token in an `HttpOnly`, `Secure`, `SameSite=Strict` cookie; only its hash is stored. 12-hour limit, 2-hour idle limit.
- **Permissions:** checked on the server for every request (never only by hiding buttons). Roles: Super Admin (4), Admin (3), Manager (2), Employee (1). A role can only manage accounts ranked below its own; Super Admin manages everyone. Nobody can delete, deactivate or demote themselves, and the last active Super Admin is protected.
- **Passwords:** there is no sign-up. New employees and password resets use a one-time link made by an administrator (expires in 72 h / 24 h, works once). No email service is needed.
- **Protection:** 5 failed sign-ins per email or 20 per IP in 15 minutes blocks further attempts; parameterised SQL only; same-origin check on every state-changing request; generic error for wrong email/password.
- **Logs:** every sign-in attempt (name, ID, time, sign-out time, IP, browser, device, result) and every administrative action. Kept 12 months.
- **Analytics:** a small beacon on public pages (skipped for staff pages and Do Not Track). No cookies, no IP stored: the "visitor" is a daily-changing hash. Country comes from Vercel's request header (estimated).

## Environment variables

Added automatically when Neon was connected to the Vercel project (do not copy them into code or git):

`DATABASE_URL` (used by the app), `DATABASE_URL_UNPOOLED` (direct connection), plus the `PG*`, `POSTGRES_*` and `NEON_*` variants. Nothing else is required.

Locally: `vercel env pull .env.local` (the file is git-ignored).

## Database setup

```bash
node scripts/migrate.mjs                      # creates the tables (safe to run again)
node scripts/create-super-admin.mjs "Full Name" email@example.com https://your-site   # first owner, once
```

The second command prints a one-time link; the owner opens it and chooses their own password. After that, create everyone else from `/staff/admin`.

To add a database change later, add `db/002_….sql`; `migrate.mjs` applies each file once.

## Local testing

`vercel dev --listen 3100` serves the site and the API together (plain `npm run dev` has no API).
