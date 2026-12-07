# WrenchRookie: notes for Claude

WrenchRookie is a car maintenance web app: live OBD-II data over Bluetooth, maintenance schedules, searchable owner's manuals, trouble-code diagnostics and AI repair guides. Owner: Michael (GitHub `mcohen55`). It is used for a 2017 Ford Explorer and a 2011 Honda CR-V.

- Real app: https://wrenchrookie.vercel.app (branch `main`)
- Test site: https://wrenchrookie-test.vercel.app (branch `staging`, Vercel sign-in required)

## Stack

- React 19 + TypeScript + Vite, React Router. Icons from `lucide-react`.
- Data on the device in IndexedDB through Dexie (`src/db.ts`); sign-in and cross-device sync through Supabase (`src/lib/sync.ts`, `supabase/migrations`).
- Live data: Web Bluetooth to an ELM327 adapter (`src/lib/obd`). Works in Chrome/Edge on a computer and in the Bluefy browser on iPhone.
- Server functions on Vercel in `api/` (`guide.ts`, `scan-document.ts`) call Claude with `ANTHROPIC_API_KEY`. They must check the Supabase sign-in token before spending credit.
- Design rules: `DESIGN.md` and `PRODUCT.md`. Read them before changing anything visual.

## Checking your work

Run `npm ci` first in a fresh checkout. Then:

- `npm run lint` (oxlint)
- `npm test` (Vitest; tests sit next to the code as `*.test.ts`, plus `api/_tests`)
- `npm run build` (type check + build)

A hook in `.claude/settings.json` lints each file you edit and runs its related tests. Fix what it reports before moving on.

## How changes go live (full rules in RELEASING.md)

- Branch from `staging` and open pull requests **into `staging`**, never `main`. Fill in `.github/pull_request_template.md`.
- Every PR that changes what a driver sees adds one plain-English line under **Coming next** in `CHANGELOG.md`: what the driver can now do, not how it was built. The app shows this list under Account > What's new, and `src/lib/release.test.ts` parses it, so keep the format.
- Releasing is `staging` to `main`; use the `/release` skill (`.claude/skills/release`).
- Only a **major** release (x.0.0) needs Michael's OK. Minor and fix releases go live without asking or announcing.
- Rollback: Vercel Instant Rollback to the previous production deployment.

## Michael's standing rules

- Michael does not use command lines or PowerShell. Never give him terminal steps; give him a link to open.
- Any design choice or design result comes with screenshots at phone (iPhone) and desktop size. Never ask him to choose a layout from words alone.
- Write for a driver, not a programmer, in the app and in messages to him.

## Things that are easy to break

- The test site and the real app share one Supabase project and its data. Migrations must keep working for the version already live: add columns or values; don't remove or rename until the live app stops using them.
- Never put personal data (VINs, service history, manuals) in the app bundle or in the repo.
- Manual PDFs live in browser storage per web address, so don't add redirects between the app's `.vercel.app` links.
- Don't hand-edit `package-lock.json` or `.env*` files (a hook blocks it). Change dependencies with npm.
