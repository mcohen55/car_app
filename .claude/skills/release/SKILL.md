---
name: release
description: Release WrenchRookie from staging to the real app (main), following RELEASING.md. Use when asked to release, ship, publish or "put live" what is on the test site.
---

# Release WrenchRookie

Follow these steps in order. RELEASING.md is the source of truth; if it disagrees with this file, follow RELEASING.md and say so.

## 1. Read what is waiting

1. Fetch `origin/staging` and `origin/main`.
2. Read the **Coming next** section of `CHANGELOG.md` on `staging`. If it is empty and `git log origin/main..origin/staging` shows no app changes, stop: there is nothing to release.
3. Read the current version from `package.json` on `staging`.

## 2. Pick the version number

- **fix** (x.y.z → x.y.z+1): only bug fixes and small polish.
- **minor** (x.y.z → x.y+1.0): anything new the driver can do.
- **major** (x.y.z → x+1.0.0): a big change in how the app works, or anything that makes the driver redo something (sign in again, re-add a car, re-import manuals).

Only a **major** release needs Michael's OK. Ask with one decision card that names the version and the headline changes, and wait. Minor and fix releases go ahead without asking and without announcing.

## 3. Version PR into staging

On a branch from `origin/staging`:

1. `npm version <x.y.z> --no-git-tag-version` (updates `package.json` and `package-lock.json` together; never hand-edit the lock file).
2. In `CHANGELOG.md`, rename `## Coming next` to `## x.y.z (Month D, YYYY)` using today's date, and put a fresh section above it, exactly:

   ```
   ## Coming next

   _Changes on the test site that aren't in the real app yet. Add a line here in every pull request._
   ```
3. Run `npm test` and `npm run build`. Both must pass (`src/lib/release.test.ts` checks the changelog format).
4. Commit as `vx.y.z: <short summary>`, open a PR into `staging`, and merge it once checks pass.

## 4. Release PR staging → main

1. Open a PR from `staging` into `main` titled `Release x.y.z`, with that version's changelog section as its description.
2. Wait for the Vercel check to pass, then merge it with a **merge commit** (not squash), so `main` and `staging` stay in step.
3. Confirm the production deployment on Vercel is READY and that https://wrenchrookie.vercel.app shows the new version under Account.

## 5. Tag

Tag `vx.y.z` on the merge commit on `main` and push the tag. If the push is refused from a cloud session, note it and move on; it is not a blocker.

## If it goes wrong

Roll back with Vercel Instant Rollback to the previous production deployment, then fix forward through `staging`.

## Afterwards

Save one line to project memory (release notes file): version, PR numbers, merge commit, deploy status. Tell Michael only if it was a major release or something failed.
