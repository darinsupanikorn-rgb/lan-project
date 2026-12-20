-- 2026-12-20: Backend Hardening — Unique Constraints & Performance Indexes
-- รันซ้ำได้ปลอดภัย (Idempotent) บน Supabase SQL Editor
-- ไม่มีการลบหรือแก้ไขข้อมูลในตาราง public.users (ถ้าพบชื่อ/อีเมลซ้ำเดิมจะแจ้ง WARNING ให้แอดมินตรวจเอง)

BEGIN;

-- 1) ล้างแถวซ้ำใน project_links (เก็บแถวล่าสุดต่อ project_id + kind) เพื่อให้สร้าง Unique Index ได้แน่นอน
DELETE FROM public.project_links a
USING public.project_links b
WHERE a.project_id = b.project_id
  AND a.kind = b.kind
  AND a.id < b.id;

CREATE UNIQUE INDEX IF NOT EXISTS idx_project_links_project_kind
  ON public.project_links (project_id, kind);

-- 2) ล้างรายงานซ้ำเดิมใน reports ก่อนสร้าง Partial Unique Indexes
-- 2.1) รายงานผู้ใช้ (target_type = 'user'): 1 ผู้รายงาน ต่อ 1 ผู้ถูกรายงาน (กันปั๊มรายงานตัดคะแนนความประพฤติ)
DELETE FROM public.reports a
USING public.reports b
WHERE a.target_type = 'user'
  AND b.target_type = 'user'
  AND a.reporter_id IS NOT NULL
  AND a.target_id = b.target_id
  AND a.reporter_id = b.reporter_id
  AND (a.created_at < b.created_at OR (a.created_at = b.created_at AND a.id < b.id));

CREATE UNIQUE INDEX IF NOT EXISTS idx_reports_unique_user_reporter
  ON public.reports (target_id, reporter_id)
  WHERE target_type = 'user' AND reporter_id IS NOT NULL;

-- 2.2) รายงานโปรเจค (target_type = 'project'): ห้ามส่งซ้ำขณะที่รายงานเดิมยังเปิดอยู่ (status = 'open')
DELETE FROM public.reports a
USING public.reports b
WHERE a.target_type = 'project'
  AND b.target_type = 'project'
  AND a.status = 'open'
  AND b.status = 'open'
  AND a.reporter_id IS NOT NULL
  AND a.target_id = b.target_id
  AND a.reporter_id = b.reporter_id
  AND (a.created_at < b.created_at OR (a.created_at = b.created_at AND a.id < b.id));

CREATE UNIQUE INDEX IF NOT EXISTS idx_reports_unique_open_project_reporter
  ON public.reports (target_id, reporter_id)
  WHERE target_type = 'project' AND status = 'open' AND reporter_id IS NOT NULL;

-- 3) Unique Index แบบไม่สนตัวพิมพ์เล็ก/ใหญ่สำหรับ users.username และ users.email
--    (ไม่ลบข้อมูลผู้ใช้เด็ดขาด: ถ้ามีข้อมูลซ้ำอยู่ก่อนแล้วจะข้ามและแจ้ง WARNING)
DO $$
DECLARE
  dup_users integer;
  dup_emails integer;
BEGIN
  SELECT COUNT(*) INTO dup_users FROM (
    SELECT lower(username) FROM public.users GROUP BY lower(username) HAVING COUNT(*) > 1
  ) s;
  IF dup_users = 0 THEN
    EXECUTE 'CREATE UNIQUE INDEX IF NOT EXISTS idx_users_lower_username ON public.users (lower(username))';
  ELSE
    RAISE WARNING 'Skipped idx_users_lower_username: found % duplicate case-insensitive username group(s)', dup_users;
  END IF;

  SELECT COUNT(*) INTO dup_emails FROM (
    SELECT lower(email) FROM public.users WHERE coalesce(email, '') <> '' GROUP BY lower(email) HAVING COUNT(*) > 1
  ) s;
  IF dup_emails = 0 THEN
    EXECUTE 'CREATE UNIQUE INDEX IF NOT EXISTS idx_users_lower_email ON public.users (lower(email)) WHERE email <> ''''';
  ELSE
    RAISE WARNING 'Skipped idx_users_lower_email: found % duplicate case-insensitive email group(s)', dup_emails;
  END IF;
END $$;

-- 4) Performance Indexes สำหรับลดคอขวดหน้าแรก โปรไฟล์ กระดิ่งแจ้งเตือน และมินิเกม
CREATE INDEX IF NOT EXISTS idx_game_sessions_user_game_active
  ON public.game_sessions (user_id, game_id, expires_at)
  WHERE consumed_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_messages_to_unread
  ON public.messages (to_id)
  WHERE read_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_projects_approved_pub
  ON public.projects (moderation_status, published_at DESC);

CREATE INDEX IF NOT EXISTS idx_likes_project_created
  ON public.likes (project_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_follows_following_created
  ON public.follows (following_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_comment_likes_comment
  ON public.comment_likes (comment_id);

COMMIT;
