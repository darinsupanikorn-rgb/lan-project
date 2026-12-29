-- 2026-12-22: กล่องความคิดเห็น (site feedback)
-- รันซ้ำได้ปลอดภัย (Idempotent) บน Supabase SQL Editor
-- เก็บข้อความแจ้งปัญหา/ข้อเสนอแนะจากสมาชิกและผู้เยี่ยมชม → แสดงในแดชบอร์ดแอดมิน

BEGIN;

create table if not exists public.feedback (
  id text primary key,
  user_id text references public.users (id) on delete set null,
  kind text not null default 'other',
  body text not null,
  contact text not null default '',
  page_path text not null default '',
  status text not null default 'open',
  created_at text not null
);

create index if not exists idx_feedback_created_at on public.feedback (created_at desc);

-- แอปใช้ server-side SQL (role เจ้าของตาราง) เท่านั้น: ปิด Data API ทั้งระดับตารางและคอลัมน์เหมือนตารางอื่น
alter table public.feedback enable row level security;
revoke all on table public.feedback from public, anon, authenticated;
DO $$
DECLARE
  cols text;
BEGIN
  SELECT string_agg(quote_ident(attname), ',') INTO cols
  FROM pg_attribute
  WHERE attrelid = 'public.feedback'::regclass AND attnum > 0 AND NOT attisdropped;
  IF cols IS NOT NULL THEN
    EXECUTE format('REVOKE ALL (%s) ON TABLE public.feedback FROM PUBLIC, anon, authenticated', cols);
  END IF;
END $$;
grant all on table public.feedback to service_role;

COMMIT;
