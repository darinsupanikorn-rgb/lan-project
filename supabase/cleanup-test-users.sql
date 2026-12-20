-- 2026-12-20: ลบผู้ใช้ทดสอบ (สมมติ) ที่สร้างไว้ตอนต้นออกจากฐานข้อมูลจริง
--
-- วิธีใช้: Supabase Dashboard → SQL Editor → วางทั้งไฟล์ → Run
--   รอบแรกจะเห็นตาราง preview + ผลหลังลบ แต่ยังไม่ commit (บรรทัด COMMIT ถูกคอมเมนต์ไว้)
--   ตรวจแล้วพอใจ → เปิดบรรทัด COMMIT แล้วรันซ้ำใน transaction เดิม หรือรันใหม่ทั้งไฟล์แบบเปิด COMMIT
--
-- ⚠️ ห้ามแตะ 'solodev' (บัญชีแอดมินจริง) และการลบถาวรต้องได้รับอนุมัติจาก Owner

BEGIN;

CREATE TEMP TABLE _cleanup_targets ON COMMIT DROP AS
SELECT id, username FROM public.users
WHERE username IN ('naphat', 'kant', 'mintdev', 'pom', 'arm')
  AND username <> 'solodev';

-- ── 1) Preview: ข้อมูลของเป้าหมายและที่อ้างถึง ─────────────────────────
SELECT u.username,
       (SELECT count(*) FROM public.projects p WHERE p.author_id = u.id) AS projects,
       (SELECT count(*) FROM public.comments c WHERE c.user_id = u.id) AS comments,
       (SELECT count(*) FROM public.likes l WHERE l.user_id = u.id) AS likes,
       (SELECT count(*) FROM public.messages m WHERE m.from_id = u.id OR m.to_id = u.id) AS messages
FROM public.users u JOIN _cleanup_targets t ON t.id = u.id
ORDER BY u.username;

-- ── 2) ลบข้อมูลลูก (FK อ้าง users แบบ NO ACTION ใน DB จริง) ─────────────
DO $$
DECLARE ids text;
BEGIN
  SELECT string_agg(quote_literal(id), ',') INTO ids FROM _cleanup_targets;
  IF ids IS NULL THEN
    RETURN;
  END IF;

  -- เกม
  EXECUTE format('delete from public.game_votes where voter_id in (%s)
      or entry_id in (select id from public.game_entries where user_id in (%s))
      or game_id in (select id from public.games where project_id in (select id from public.projects where author_id in (%s)))', ids, ids, ids);
  EXECUTE format('delete from public.game_plays where user_id in (%s)
      or game_id in (select id from public.games where project_id in (select id from public.projects where author_id in (%s)))', ids, ids);
  EXECUTE format('delete from public.game_entries where user_id in (%s)
      or project_id in (select id from public.projects where author_id in (%s))', ids, ids);
  EXECUTE format('delete from public.games where project_id in (select id from public.projects where author_id in (%s))', ids);

  -- ชุมชน/โปรไฟล์
  IF to_regclass('public.profile_ratings') IS NOT NULL THEN
    EXECUTE format('delete from public.profile_ratings where rater_id in (%s) or target_id in (%s)', ids, ids);
  END IF;
  IF to_regclass('public.profile_reviews') IS NOT NULL THEN
    EXECUTE format('delete from public.profile_reviews where author_id in (%s) or target_id in (%s)', ids, ids);
  END IF;
  IF to_regclass('public.blocks') IS NOT NULL THEN
    EXECUTE format('delete from public.blocks where blocker_id in (%s) or blocked_id in (%s)', ids, ids);
  END IF;
  IF to_regclass('public.onboarding') IS NOT NULL THEN
    EXECUTE format('delete from public.onboarding where user_id in (%s)', ids);
  END IF;
  IF to_regclass('public.ai_messages') IS NOT NULL THEN
    EXECUTE format('delete from public.ai_messages where user_id in (%s)', ids);
  END IF;
  IF to_regclass('public.gc_comments') IS NOT NULL THEN
    EXECUTE format('delete from public.gc_comments where user_id in (%s) or post_id in (select id from public.gc_posts where user_id in (%s))', ids, ids);
  END IF;
  IF to_regclass('public.gc_likes') IS NOT NULL THEN
    EXECUTE format('delete from public.gc_likes where user_id in (%s) or post_id in (select id from public.gc_posts where user_id in (%s))', ids, ids);
  END IF;
  IF to_regclass('public.gc_posts') IS NOT NULL THEN
    EXECUTE format('delete from public.gc_posts where user_id in (%s)', ids);
  END IF;
  IF to_regclass('public.market_items') IS NOT NULL THEN
    EXECUTE format('delete from public.market_items where seller_id in (%s) or buyer_id in (%s)', ids, ids);
  END IF;
  IF to_regclass('public.mb_scores') IS NOT NULL THEN
    EXECUTE format('delete from public.mb_scores where user_id in (%s) or room_id in (select id from public.mb_rooms where host_id in (%s) or guest_id in (%s))', ids, ids, ids);
  END IF;
  IF to_regclass('public.mb_rooms') IS NOT NULL THEN
    EXECUTE format('delete from public.mb_rooms where host_id in (%s) or guest_id in (%s)', ids, ids);
  END IF;
  IF to_regclass('public.study_tasks') IS NOT NULL THEN
    EXECUTE format('delete from public.study_tasks where user_id in (%s)', ids);
  END IF;
  IF to_regclass('public.period_logs') IS NOT NULL THEN
    EXECUTE format('delete from public.period_logs where user_id in (%s)', ids);
  END IF;
  IF to_regclass('public.rr_bookings') IS NOT NULL THEN
    EXECUTE format('delete from public.rr_bookings where user_id in (%s)', ids);
  END IF;
  IF to_regclass('public.mt_goal') IS NOT NULL THEN
    EXECUTE format('delete from public.mt_goal where user_id in (%s)', ids);
  END IF;
  IF to_regclass('public.mt_tx') IS NOT NULL THEN
    EXECUTE format('delete from public.mt_tx where user_id in (%s)', ids);
  END IF;

  -- โปรเจคและของที่อ้างโปรเจค
  EXECUTE format('delete from public.forks where user_id in (%s) or project_id in (select id from public.projects where author_id in (%s))', ids, ids);
  EXECUTE format('delete from public.comments where user_id in (%s) or project_id in (select id from public.projects where author_id in (%s))', ids, ids);
  EXECUTE format('delete from public.likes where user_id in (%s) or project_id in (select id from public.projects where author_id in (%s))', ids, ids);
  EXECUTE format('delete from public.project_links where project_id in (select id from public.projects where author_id in (%s))', ids);
  IF to_regclass('public.comment_likes') IS NOT NULL THEN
    EXECUTE format('delete from public.comment_likes where user_id in (%s)', ids);
  END IF;
  IF to_regclass('public.project_ping_dedupes') IS NOT NULL THEN
    EXECUTE format('delete from public.project_ping_dedupes where viewer_key in (select ''u:'' || unnest(%s::text[])) or project_id in (select id from public.projects where author_id in (%s))', ids, ids);
  END IF;

  EXECUTE format('delete from public.follows where follower_id in (%s) or following_id in (%s)', ids, ids);
  EXECUTE format('delete from public.messages where from_id in (%s) or to_id in (%s)', ids, ids);
  EXECUTE format('delete from public.reports where reporter_id in (%s)', ids);

  EXECUTE format('delete from public.projects where author_id in (%s)', ids);
  EXECUTE format('delete from public.users where id in (%s)', ids);
END $$;

-- ── 3) ตรวจผล: ต้องเหลือ 0 ───────────────────────────────────────────
SELECT count(*) AS remaining_users FROM public.users
WHERE username IN ('naphat', 'kant', 'mintdev', 'pom', 'arm');

-- ── 4) ตัดสินใจ: เปิด COMMIT เมื่อแน่ใจ (หรือ ROLLBACK เพื่อยกเลิก) ─────
-- COMMIT;
-- ROLLBACK;
