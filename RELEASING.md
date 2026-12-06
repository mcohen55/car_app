# How changes reach WrenchRookie

There are three branches that matter and two copies of the app.

| Branch | Copy of the app | Link |
| --- | --- | --- |
| `main` | The real app | https://wrenchrookie.vercel.app (main link; wrenchbuddy / explorer-crv-garage / garagewise .vercel.app also work) |
| `staging` | The test site | https://wrenchrookie-test.vercel.app (Vercel sign-in required; wrenchbuddy-test also works) |
| feature branches | A preview per pull request | the link Vercel posts on the pull request |

## Everyday changes

1. Branch from `staging`, make the change, and open a pull request **into `staging`**.
2. Add a plain-English line under **Coming next** in `CHANGELOG.md` (what the driver can now do, not how).
3. When the pull request is merged, the test site updates by itself in about a minute.

Never open feature pull requests into `main`.

## Releasing to the real app

1. Decide the new version number from what's under **Coming next**:
   - **fix** (1.0.0 → 1.0.1): only bug fixes and small polish.
   - **minor** (1.0.0 → 1.1.0): anything new the driver can do.
   - **major** (1.0.0 → 2.0.0): a big change in how the app works, or anything that needs the driver to redo something.
2. On a branch from `staging`: set `version` in `package.json` (and `package-lock.json`), and rename **Coming next** to `## x.y.z (Month D, YYYY)`, leaving a fresh empty **Coming next** section above it. Merge that into `staging`.
3. Open a pull request from `staging` into `main` titled `Release x.y.z`, with the changelog section as its description.
4. Merging it publishes the real app. Then tag the release (`vx.y.z`) on `main`.

## Undoing a bad release

In Vercel, open the car-app project's Deployments, pick the previous production deployment and choose **Instant Rollback**. Then fix forward through `staging`.

## Things the test site shares with the real app

- **Data**: both use the same Supabase project and the same sign-in, so the test site shows real data. Database changes (`supabase/migrations`) must keep working for the version already live: add columns or values, don't remove or rename until the real app no longer uses them.
- **AI features**: `ANTHROPIC_API_KEY` must be set for Preview as well as Production for repair guides and bill scanning to work on the test site.

The app shows its version under Account and in the sidebar, and every copy except the real app has an orange "Test site" / "Preview" strip across the top.
