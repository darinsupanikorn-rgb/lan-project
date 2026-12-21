-- 2026-12-21: Performance Indexes — Chat, User Member Rank & Media Access Lookups
-- รันซ้ำได้ปลอดภัย (Idempotent) บน Supabase SQL Editor

BEGIN;

-- 1) หน้า /chat (conversationsFor): เร่งความเร็วคิวรีข้อความขาเข้าตามลำดับเวลา
CREATE INDEX IF NOT EXISTS idx_messages_to_created
  ON public.messages (to_id, created_at DESC);

-- 2) คำนวณลำดับสมาชิก (member_no) ใน USER_SELECT โดยไม่ต้องสแกนทั้งตาราง users
CREATE INDEX IF NOT EXISTS idx_users_created_id
  ON public.users (created_at, id);

-- 3) เร่งความเร็วการตรวจสิทธิ์ไฟล์มีเดีย (/api/media canAccess) จาก Full Table Scan เป็น Index Lookup
CREATE INDEX IF NOT EXISTS idx_users_avatar_url
  ON public.users (avatar_url)
  WHERE avatar_url <> '';

CREATE INDEX IF NOT EXISTS idx_users_cover_url
  ON public.users (cover_url)
  WHERE cover_url <> '';

CREATE INDEX IF NOT EXISTS idx_projects_cover_url
  ON public.projects (cover_url)
  WHERE cover_url <> '';

CREATE INDEX IF NOT EXISTS idx_projects_video_url
  ON public.projects (video_url)
  WHERE video_url <> '';

CREATE INDEX IF NOT EXISTS idx_profile_reviews_image_url
  ON public.profile_reviews (image_url)
  WHERE image_url <> '';

-- 4) เร่งความเร็วการดึงโปรเจคตามหมวดหมู่ที่ผ่านการอนุมัติแล้ว
CREATE INDEX IF NOT EXISTS idx_projects_cat_approved_pub
  ON public.projects (category, published_at DESC)
  WHERE coalesce(moderation_status, 'approved') = 'approved';

COMMIT;
