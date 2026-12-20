# Authentication rollout

Drain the old app instances first. Apply `supabase/auth-sessions.sql` and then `supabase/lockdown-app-tables.sql` after the existing application schema, then start the patched build with the server-only `SUPABASE_DB_URL` over HTTPS. Use the table owner for migration. If the application uses another database role, grant that role USAGE on `sila_private` and SELECT, INSERT and DELETE on its sessions table. Keep the private schema outside the Supabase Data API. The lockdown migration revokes direct client access to every app-owned table confirmed in the source inventory. Inventory external Data API consumers before rollout. Check inherited privileges and any custom policies, grants, views or RPCs in the deployed database. The app accesses users through server-side SQL.

Existing `salt:hash` scrypt credentials continue to work. All users sign in again after rollout. Logout revokes the current token. Password changes revoke all sessions for that user. Expiration is enforced by PostgreSQL after 30 days. Periodically remove expired rows using `DELETE FROM sila_private.sessions WHERE expires_at <= now()`.

## Passwordless demos and recovery

Leave shared demo profiles locked. For a personal account, a trusted operator must verify the owner using pre-existing independent records and a previously verified contact channel. A public profile, username or newly supplied email is insufficient. If ownership cannot be established, leave the account locked. For a verified owner, generate a unique high-entropy temporary password in a password manager. With a trusted offline tool, generate 16 random salt bytes encoded as lowercase hex and derive 64 bytes with Node scrypt using that hex string as salt. Store `salt:derivedHex` with a parameterized owner-only update to the verified user ID and delete all sessions for that ID in the same transaction. Deliver the temporary secret over the verified private channel and ask the owner to change it on first login. Avoid putting secrets in SQL history, logs or tickets. Record the verification and operator identity separately. The app has no public enrollment or recovery endpoint.

## D2 check plan

Review login, session resolution, credential changes, deletion, schema permissions and all cookie consumers against the installed Next authentication and cookies documentation. Exercise the rendered forms and server actions on a newly initialized local PostgreSQL cluster with synthetic users. Check denial and success through settings, DB row survival on failed proof, logout, expiry, and deletion. Run lint and a production build. Hand the patch, command outputs and exit codes to the independent parent reviewer before deployment.

## Maker evidence · 2026-12-10

From `apps/silanakhon`, `npm run lint` exited 0. `npm run build` exited 0 with Next 16.5.0, successful TypeScript checks and 11 static pages generated. Both database URL variables for the build pointed to an unused loopback port. For the functional check, install `embedded-postgres@19.0.0-beta.20` in a temporary npm prefix, set `SILA_QA_TOOLS` to that directory, then run `node docs/qa/check-auth.mjs` after building. The script creates a fresh loopback cluster and starts the production build on a separate loopback port. It supplies synthetic credentials and overrides the application's database URLs. The first fixture initialization hit a Windows WIN874 encoding error (exit 1). The runner now initializes UTF-8 explicitly. The final run exited 0 and printed the following results.

```text
PASS client roles denied access to users and private sessions
PASS invalid credential, passwordless and suspended login denied
PASS verified session, cookie flags, legacy/raw ID denial, expiry and logout
PASS password change revoked all sessions and previous credential
PASS owner project deletion required fresh current password
PASS deletion required fresh current password and removed only the synthetic owner
```

The fixture supplies app dependencies absent from the historical bootstrap SQL. The checks covered real server-rendered forms, Server Actions and database state on synthetic accounts, including deletion of a project without dependent records. The standalone profile screenshot runner was updated for fixture credentials and was not run against existing accounts.

## Deployment evidence · 2026-12-10

The 31-table migration committed on the application database. Post-commit catalog checks returned 31 public tables, zero tables with effective client read/write privileges, zero PUBLIC table or column grants, 46 validated public foreign keys, and zero unvalidated foreign keys. The session FK to `users` has validated `ON DELETE CASCADE`. The runtime role has session schema usage and SELECT, INSERT and DELETE. Storage contained zero buckets and zero policies. Application data access uses server-side SQL. Import scripts use the service role. Existing bootstrap SQL no longer grants all public tables to client roles. Future app migrations must explicitly revoke Supabase creation-time grants on their own objects.

The final `npm run lint`, `npm run build`, and isolated `node docs/qa/check-auth.mjs` passed. Two independent credentialed sessions saw only their own inbox and thread fixtures. Private project metadata, page content and a legacy `/uploads` URL were restricted to the owner. Follower access passed after the fixture's visibility change. Passwordless login, session expiry and revocation, account deletion and project deletion also passed. New uploads use `data/uploads`; legacy files are authorized by their database references. Media fetched when it was public may already exist in third-party or browser caches. External image and video URLs remain controlled by their hosts.

Patched Next.js started on loopback port 3000. `/` and `/login` returned HTTP 200 with the homepage and credential form markers. Guest `/chat` and `/settings` emitted the documented Next.js streamed redirect to the login form with the matching return path. Tests did not sign into or change real user accounts.

Cloudflare returned HTTP 429 on the first provisioning request. A single retry registered one quick tunnel at the Bangkok edge at 10:57 UTC. After DNS propagation, Google and Cloudflare public resolvers agreed on the address. HTTPS requests using public DNS and certificate verification passed for `/` (homepage marker), `/login` (credential form), and `/chat` (guest redirect to `/login?next=/chat`). Process inventory showed one `cloudflared` instance. Public hostname at verification was `pressing-employee-electro-senior.trycloudflare.com`.
