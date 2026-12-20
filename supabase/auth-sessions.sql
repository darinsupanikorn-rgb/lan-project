BEGIN;
CREATE SCHEMA IF NOT EXISTS sila_private;
REVOKE ALL ON SCHEMA sila_private FROM PUBLIC, anon, authenticated;
CREATE TABLE IF NOT EXISTS sila_private.sessions (
  token_hash text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user_id ON sila_private.sessions(user_id);
REVOKE ALL ON sila_private.sessions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.users FROM PUBLIC, anon, authenticated;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS banned integer DEFAULT 0;
COMMIT;
