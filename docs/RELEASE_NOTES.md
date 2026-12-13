# Release Notes & Reload Prompt (`AUN-RELEASE-NOTES`)

Covers Story 3 of epic `AUN-RELEASE-NOTES` (Linear `AUN-925`): structured release notes in CI, D1 indexing & troubleshooting in the CMS admin, unread nav badge, and the Bunny-style "New version" reload prompt.

## 1. Release CI & rollback (`scripts/release/`)

- `.github/workflows/release-note-check.yml` (`scripts/release/check-pr-release-note.ts`) runs on every PR (`opened`, `edited`, `synchronize`, `reopened`) and requires `Release note: <plain English>` + `Release note (ar): <plain Arabic>` (or `Release note: none` for internal-only changes; Dependabot counts as `none`) whenever product code is touched.
- After the `production` job succeeds in `.github/workflows/release.yml`, the `publish-release-notes` job runs `scripts/release/publish-release-notes.ts publish`.
- It collects merged PRs between the previous `vYYYY.MM.DD[.N]` tag and the current tag, splits them into products `"cms"` and `"www"` by touched paths (`scripts/release/release-notes.ts`), skips `Release note: none` and Dependabot PRs, prefers user-facing `feat` notes over filler, redacts security PRs to plain wording (`Security fix` / `إصلاح أمني`), attaches `release-notes.json` (schema v1) to the tag's GitHub Release, and writes readable markdown to the release body.
- Running `.github/workflows/rollback.yml` for `production` (non-dry-run) runs `publish-release-notes.ts rollback`, marking the GitHub Release and its `release-notes.json` asset with `status: "rolled-back"` and the rollback run link.
- `AlUmmahNowUI` (`apps/www`, `www.alummahnow.net`) runs its own matching `publish-release-notes` / `rollback` workflow steps for product `"www"`.

## 2. Indexer & D1 storage (`src/lib/release-notes/`, `migrations/0030_release_notes.sql`)

- Polls public GitHub Atom feeds (`releases.atom`, plus `tags.atom` on backfill) for both `AlUmmahNowCMS` and `AlUmmahNowUI` and downloads public `release-notes.json` assets — no GitHub API token is used.
- Runs as a D1 job queue (`release_index_jobs`) processed by the minute cron (new feed polls enqueued every 5 minutes) and on demand via **Check now** (`POST /admin/api/releases/check`) or **Backfill older releases** (`POST /admin/api/releases/backfill`).
- Failed jobs retry with exponential backoff (1 min → 30 min, 5 attempts) and then move to `status = 'dead'` (DLQ state), flagging the CMS Overview page and `/releases` with a **Retry** button and full per-job structured logs (`logs_json`). Succeeding later auto-resolves prior dead jobs for that `(repo, tag)`.
- Stored idempotently in `release_notes` by `(repo, tag, product)`. Historical releases before `release-notes.json` existed pull plain bilingual summaries and 1–4 highlights from the checked-in `src/lib/release-notes/history.json` (`src/lib/release-notes/history.ts`) rather than showing "Summary not written"; admin editorial edits (`edited_at IS NOT NULL`) still override both and are audited in `release_note_edits`.

## 3. Release notes screen & unread badge (`src/admin/screens/releases.tsx`)

- Linked from the left nav under **Site → Release notes** (`/releases`) with bidirectional links to **Site settings** (`/site`).
- Tracks unread releases per staff user in `release_notes_seen` and displays an unread count badge on the nav item until `/releases` is opened.
- Supports product tabs (**All / Site / CMS**), search, deep links (`#v2026.12.12`), status badges (**Live / Rolled back / Superseded**), local timestamps with UTC on hover, LTR-isolated Technical details disclosures, admin summary editing, and the Indexer jobs & logs panel.

## 4. "New version" reload prompt (`src/admin/client/version-prompt.ts`)

- Build version is injected via wrangler `--define __APP_VERSION__` (release tag in `release.yml`, short SHA in `deploy-qa.yml`, fallback `CF_VERSION_METADATA.id` / `"dev"`), embedded in `<meta name="app-version">`, and served at `GET /version.json` (`Cache-Control: no-store`, zero D1 queries).
- Polls every 5 minutes while visible, on window focus / `visibilitychange`, and immediately on script/CSS asset or dynamic import failures.
- Shows a non-blocking `role="status"` bar with **Reload** (checks `leaveReason()` and opens the in-app `LeaveDialog` before reloading when unsaved changes exist), **What's new** (`/releases#<tag>`), and **Later** (dismisses for 30 minutes or until a newer version arrives). Never auto-reloads.
