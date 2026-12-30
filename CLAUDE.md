# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## Required workflow: every change goes through a pull request

- **Never commit or push directly to `main`**, however small the change (docs, CSS and config included). Merging to `main` deploys to production on Vercel.
- Before the first edit, branch from the latest `main`: `git fetch origin main && git switch -c <type>/<topic> origin/main` (`feat/`, `fix/`, `style/`, `perf/`, `docs/`).
- Push the branch, open a PR against `main`, and report the checks that were run. Do not merge until the owner approves that PR; PRs are squash-merged.
- A PR does not cover changes to the production database or Supabase Storage. Those cannot be undone by reverting: get explicit owner approval, do a dry run, and back up first.

## Commands

```bash
npm install
npm run dev          # http://localhost:3000
npm run lint
npx tsc --noEmit
npm run build
```

There is no test runner or `npm test`. Checks are standalone scripts in `docs/qa/`, each run on its own from the repo root:

```bash
# Unit checks: no build or database (Node 22.18+, imports .ts directly)
node docs/qa/check-safe-path.mjs
node docs/qa/check-digest-cursor.mjs

# E2E checks: run `npm run build` first. They start a disposable Postgres and never use the real database.
# SILA_QA_TOOLS is a directory outside the repo where `npm i embedded-postgres` was run.
SILA_QA_TOOLS=<dir> node docs/qa/check-storage-cleanup.mjs
```

- Other E2E checks: `check-auth`, `check-rate-limit`, `check-rate-limit-independent`, `check-storage-oneoff-gc` (the last needs no build). Postgres refuses to run as root.
- `check-categories`, `check-community`, `check-home-fixes`, `check-overlay-cover-nav` and `check-profile*` drive a Chrome already listening on debugging port 9222, against the app on localhost:3000.
- Rust math engine: see AGENTS.md. `math-engine.wasm.base64.ts` is generated; do not edit it.

## Architecture

Next.js 16 App Router on Vercel, with Supabase Postgres and Storage. Server Components read through `src/lib/queries.ts`; writes are Server Actions in `src/app/actions.ts` (mini-apps under `src/app/play/*` have their own `actions.ts`). UI text and most comments are in Thai.

**README.md is partly out of date**: it describes a local SQLite database and `cd apps/silanakhon`. The app now runs on Postgres from the repo root.

### Database
- `src/lib/db.ts` wraps `pg` in a SQLite-like async API: `db.prepare(sql).get/all/run(...args)`. **Every `?` in the SQL becomes `$n`**, so the jsonb `?` operator cannot be used; use `jsonb_exists()`.
- Inside `transaction(async (tx) => ...)`, use `tx`, not `db`.
- There is no migration tool: SQL files in `supabase/` are applied by hand. `schema.sql` does not contain every production table. New tables must revoke Supabase's default client grants (see `docs/authentication.md`); the app reaches data only through server-side SQL.
- Production foreign keys are mostly NO ACTION. A new table that references users or projects must also be handled in `deleteAccountData` and `deleteProjectAction`.

### Auth and visibility
- Auth is custom, not Supabase Auth: scrypt passwords, and hashed session tokens in `sila_private.sessions` (`src/lib/session.ts`). Google and GitHub OAuth live under `src/app/api/auth/`.
- Use `getCurrentUser()`, or `getCurrentUserLite()` when only the id is needed. Destructive actions re-check the password with `proveCurrentPassword`.
- Admins come from `ADMIN_USERNAMES` / `ADMIN_EMAILS` (`src/lib/admin.ts`). `users.role` is mainly a profile type (viewer/developer/both), not a permission level.
- `visibleOwner` and `visibleProjects` in `queries.ts` enforce profile privacy and moderation status. New project reads must go through them. New projects, and approved ones whose content changes, become `pending`.
- Write actions are rate limited with `allowAttempt`, using policies in `src/lib/rate-limit.ts` and counters in the `login_attempts` table.

### Caching
Guest feeds use `unstable_cache` tagged `home-feed`, `projects` and `ranks`. Mutations that affect them must call `updateTag` in Server Actions, or `revalidateTag(tag, "max")` in Route Handlers.

### Uploads
- Files live in the private `media` bucket, or `data/uploads/` when Storage is not configured. The database stores `/uploads/<name>`, which `next.config.ts` rewrites to `/api/media`; that route checks the database before serving a file.
- Six columns can reference a file: `users.avatar_url`, `users.cover_url`, `projects.cover_url`, `projects.video_url`, `projects.gallery`, `profile_reviews.image_url`. **A new column that stores uploads must be added to `src/lib/upload-refs.ts`, `scripts/storage-orphans-gc.mjs` and `canAccess` in the media route**, or its files will be treated as orphans and may be deleted.
- Delete files only with `deleteUploadsIfUnreferenced`, after the transaction commits. If saving fails after an upload, clean up the new file the same way.
- `/api/cron/storage-gc` is a dry run unless called with `?apply=1`, and is deliberately not scheduled in `vercel.json`.

### Styling
Global CSS is layered by import order in `src/app/layout.tsx`: `globals` → `community` → `compact` → `calm` → `brand` → `desk`. Later files override earlier ones, so check them before editing a rule in `globals.css`. Dark mode uses `[data-theme="dark"]`.

## Links and languages

- Import `Link` from `@/components/Link`, not `next/link`. It prefetches only after touch/hover; the default prefetches every visible link (24–45 server requests per page).
- Write UI text in Thai as usual. `src/i18n` is the JSX runtime (`jsxImportSource`): when the `lan_lang` cookie is `en` it swaps strings found in `src/i18n/en.json` and leaves everything else (including user content) as is. Add the English next to any new Thai string; `{#0}` matches a number, `{0}` any text. Text passed outside JSX (metadata, `alert`) is not translated.
- User-written content is translated by `src/lib/translate.ts` (memory → `src/i18n/projects-en.json` → `translations` table → Gemini, needs `GEMINI_API_KEY`). Pages call `localizeProjects` / `translateFields` / `translateTexts` on data just before rendering; edit forms, search ranking and `/admin/moderation` keep the original. Never pass private chat messages to it: text is sent to an outside service.
- `src/i18n/current.ts` reads the cookie through a Next internal module. After upgrading Next run `node docs/qa/check-i18n.mjs <url>`.
