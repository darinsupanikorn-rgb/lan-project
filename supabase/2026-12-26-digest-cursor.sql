-- 2026-12-26: digest cursor rotation (กันผู้ใช้ที่ไม่มี event แย่งคิว LIMIT 200)
-- รันซ้ำได้ปลอดภัย (Idempotent) บน Supabase SQL Editor
-- digest_checked_at = เวลาที่รอบ digest ล่าสุดสแกนผู้ใช้นี้ (อัปเดตทุกครั้งไม่ว่ามี event หรือไม่)
-- ใช้เรียงคิวหมุนเวียนแทน digest_sent_at เพื่อไม่ให้ผู้ใช้ที่ไม่มี event ค้างหัวคิวตลอด
-- ส่วน digest_sent_at ยังเป็น cursor ของ event ที่ส่งแล้ว (ตั้งเป็นเวลาเริ่มรอบ runAt)

BEGIN;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS digest_checked_at text;

CREATE INDEX IF NOT EXISTS idx_users_digest_checked_at
  ON public.users (digest_checked_at ASC NULLS FIRST, id ASC);

COMMIT;
