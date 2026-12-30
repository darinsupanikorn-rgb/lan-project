-- 2026-12-30: ที่เก็บคำแปลอัตโนมัติ (เนื้อหาที่ผู้ใช้เขียน)
-- รันซ้ำได้ปลอดภัย (Idempotent) บน Supabase SQL Editor
-- key = sha256 ของภาษา + ข้อความต้นฉบับ จึงไม่ต้องเก็บต้นฉบับซ้ำ

BEGIN;

create table if not exists public.translations (
  key text primary key,
  lang text not null check (lang in ('th', 'en')),
  text text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_translations_created_at on public.translations (created_at);

-- แอปใช้ server-side SQL (role เจ้าของตาราง) เท่านั้น: ปิด Data API เหมือนตารางอื่น
alter table public.translations enable row level security;
revoke all on table public.translations from public, anon, authenticated;
revoke all (key, lang, text, created_at) on table public.translations from public, anon, authenticated;
grant all on table public.translations to service_role;

COMMIT;

-- ควรได้ rls = true และ anon_read = false
select relrowsecurity as rls, has_table_privilege('anon', 'public.translations', 'select') as anon_read
from pg_class where oid = 'public.translations'::regclass;
