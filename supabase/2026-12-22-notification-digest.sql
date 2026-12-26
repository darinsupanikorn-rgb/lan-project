-- 2026-12-22: Daily notification digest
-- รันซ้ำได้ปลอดภัย (Idempotent) บน Supabase SQL Editor
-- เก็บเวลาที่ส่งอีเมลสรุปล่าสุดต่อผู้ใช้ เพื่อไม่ส่งการแจ้งเตือนเดิมซ้ำ

BEGIN;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS digest_sent_at text;

CREATE INDEX IF NOT EXISTS idx_users_digest_sent_at
  ON public.users (digest_sent_at)
  WHERE digest_sent_at IS NOT NULL;

COMMIT;
