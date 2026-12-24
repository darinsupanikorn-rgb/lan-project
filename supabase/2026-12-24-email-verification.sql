-- 2026-12-24: Security Fix — Verified Email, Pending Email Change & DB Admin Role
-- รันซ้ำได้ปลอดภัย (Idempotent) บน Supabase SQL Editor โดยไม่กระทบหรือล็อกเอาต์ผู้ใช้เดิม

BEGIN;
SET LOCAL lock_timeout = '10s';

-- 1) เพิ่มคอลัมน์สิทธิ์แอดมินและสถานะยืนยันอีเมลใน public.users
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS is_admin boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS email_verified boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS email_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS pending_email text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS email_verify_token_hash text,
  ADD COLUMN IF NOT EXISTS email_verify_expires_at timestamptz;

-- 2) Backfill ผู้ดูแลระบบเดิมในฐานข้อมูล เพื่อไม่ให้แอดมินเดิมเสียสิทธิ์หลังยกเลิกการเช็ค ADMIN_USERNAMES ตอนรันไทม์
--    (หากระบบจริงเคยตั้ง ADMIN_USERNAMES อื่นเพิ่มเติม ให้รัน UPDATE public.users SET is_admin = true WHERE lower(username) = '<ชื่อแอดมิน>';)
UPDATE public.users
SET is_admin = true
WHERE is_admin = false
  AND (coalesce(role, '') = 'admin' OR lower(username) = 'solodev');

-- 3) Backfill บัญชีที่ผูก Google Sign-In อยู่แล้วให้ถือว่าอีเมลยืนยันแล้ว
--    (Google OAuth callback บังคับตรวจ payload.email_verified = true ตั้งแต่ก่อนสร้าง/เชื่อมบัญชี)
UPDATE public.users
SET email_verified = true,
    email_verified_at = coalesce(email_verified_at, now())
WHERE email_verified = false
  AND coalesce(social_google, 0) = 1
  AND coalesce(email, '') <> '';

-- 4) ปรับ Unique Index ของอีเมลให้บังคับเฉพาะอีเมลที่ยืนยันแล้ว (email_verified = true)
--    เพื่อไม่ให้ผู้โจมตีสมัครดักจองอีเมลที่ยังไม่ยืนยันเพื่อบล็อกเจ้าของตัวจริง (Pre-Account Squatting / DoS)
DROP INDEX IF EXISTS public.idx_users_lower_email;

DO $$
DECLARE
  dup_verified integer;
BEGIN
  SELECT COUNT(*) INTO dup_verified FROM (
    SELECT lower(email)
    FROM public.users
    WHERE coalesce(email, '') <> '' AND email_verified = true
    GROUP BY lower(email)
    HAVING COUNT(*) > 1
  ) s;

  IF dup_verified = 0 THEN
    EXECUTE 'CREATE UNIQUE INDEX IF NOT EXISTS idx_users_lower_verified_email ON public.users (lower(email)) WHERE email <> '''' AND email_verified = true';
  ELSE
    RAISE WARNING 'Skipped idx_users_lower_verified_email: found % duplicate verified email group(s)', dup_verified;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_users_email_verify_token
  ON public.users (email_verify_token_hash)
  WHERE email_verify_token_hash IS NOT NULL;

-- 5) ปิดสิทธิ์เข้าถึงโดยตรงจาก client roles (PUBLIC, anon, authenticated) ทั้งระดับตารางและคอลัมน์ใหม่
DO $$
DECLARE
  cols text;
BEGIN
  REVOKE ALL ON TABLE public.users FROM PUBLIC, anon, authenticated;
  SELECT string_agg(quote_ident(attname), ',') INTO cols
  FROM pg_attribute
  WHERE attrelid = 'public.users'::regclass AND attnum > 0 AND NOT attisdropped;
  IF cols IS NOT NULL THEN
    EXECUTE format('REVOKE ALL (%s) ON TABLE public.users FROM PUBLIC, anon, authenticated', cols);
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT ALL ON TABLE public.users TO service_role;
  END IF;
END $$;

COMMIT;
