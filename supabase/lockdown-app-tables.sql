BEGIN;
SET LOCAL lock_timeout = '10s';
DO $migration$
DECLARE
  name text;
  rel regclass;
  cols text;
  seq regclass;
  role_name text;
  r record;
BEGIN
  -- pre-check ตารางให้ครบก่อนแตะตารางใด ๆ: ถ้าขาดตารางใดจะรายงานชื่อตารางทั้งหมดที่ขาดในครั้งเดียว (และ rollback ทั้งก้อน)
  IF EXISTS (
    SELECT 1 FROM unnest(ARRAY['ai_messages','blocks','comment_likes','comments','feedback','follows','forks','game_entries',
      'game_plays','game_sessions','game_votes','games','gc_comments','gc_likes','gc_posts','likes',
      'login_attempts','market_items','mb_rooms','mb_scores','messages','mt_goal','mt_tx','news',
      'onboarding','period_logs','profile_ratings','profile_reviews','project_links',
      'project_ping_dedupes','projects','reports','rr_bookings','rr_rooms','study_tasks','users']) AS t(name)
    WHERE to_regclass('public.' || t.name) IS NULL
  ) THEN
    RAISE EXCEPTION 'Missing tables before lockdown (run schema.sql / auth-sessions.sql first): %',
      (SELECT string_agg(t.name, ', ' ORDER BY t.name)
         FROM unnest(ARRAY['ai_messages','blocks','comment_likes','comments','feedback','follows','forks','game_entries',
           'game_plays','game_sessions','game_votes','games','gc_comments','gc_likes','gc_posts','likes',
           'login_attempts','market_items','mb_rooms','mb_scores','messages','mt_goal','mt_tx','news',
           'onboarding','period_logs','profile_ratings','profile_reviews','project_links',
           'project_ping_dedupes','projects','reports','rr_bookings','rr_rooms','study_tasks','users']) AS t(name)
        WHERE to_regclass('public.' || t.name) IS NULL);
  END IF;

  FOREACH name IN ARRAY ARRAY['ai_messages','blocks','comment_likes','comments','feedback','follows','forks','game_entries',
    'game_plays','game_sessions','game_votes','games','gc_comments','gc_likes','gc_posts','likes',
    'login_attempts','market_items','mb_rooms','mb_scores','messages','mt_goal','mt_tx','news',
    'onboarding','period_logs','profile_ratings','profile_reviews','project_links',
    'project_ping_dedupes','projects','reports','rr_bookings','rr_rooms','study_tasks','users'] LOOP
    rel := format('public.%I',name)::regclass;
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY',rel);
    EXECUTE format('REVOKE ALL ON TABLE %s FROM PUBLIC, anon, authenticated',rel);
    SELECT string_agg(quote_ident(attname),',') INTO cols FROM pg_attribute
      WHERE attrelid=rel AND attnum>0 AND NOT attisdropped;
    EXECUTE format('REVOKE ALL (%s) ON TABLE %s FROM PUBLIC, anon, authenticated',cols,rel);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      EXECUTE format('GRANT ALL ON TABLE %s TO service_role',rel);
    END IF;
    FOR seq IN SELECT objid::regclass FROM pg_depend d JOIN pg_class c ON c.oid=d.objid
      WHERE d.classid='pg_class'::regclass AND d.refclassid='pg_class'::regclass
        AND refobjid=rel AND c.relkind='S' AND deptype IN ('a','i') LOOP
      EXECUTE format('REVOKE ALL ON SEQUENCE %s FROM PUBLIC, anon, authenticated',seq);
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
        EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE %s TO service_role',seq);
      END IF;
      IF has_sequence_privilege('anon',seq,'SELECT,UPDATE,USAGE') OR has_sequence_privilege('authenticated',seq,'SELECT,UPDATE,USAGE') THEN
        RAISE EXCEPTION 'Unexpected sequence access for %',seq;
      END IF;
    END LOOP;
    FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
      IF has_table_privilege(role_name,rel,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        OR has_any_column_privilege(role_name,rel,'SELECT,INSERT,UPDATE,REFERENCES') THEN
        RAISE EXCEPTION 'Unexpected client access to %',rel;
      END IF;
    END LOOP;
  END LOOP;

  -- ยืนยันครอบคลุมทุกตารางจริงใน schema public (กันตารางใหม่ในอนาคตตกหล่นจากรายการข้างบน)
  FOR r IN SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public' LOOP
    rel := format('public.%I', r.tablename)::regclass;
    IF NOT r.rowsecurity THEN
      RAISE EXCEPTION 'RLS is not enabled on public.%', r.tablename;
    END IF;
    FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
      IF has_table_privilege(role_name,rel,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        OR has_any_column_privilege(role_name,rel,'SELECT,INSERT,UPDATE,REFERENCES') THEN
        RAISE EXCEPTION 'Unlisted public table % still grants client access to %', r.tablename, role_name;
      END IF;
    END LOOP;
  END LOOP;

  IF has_schema_privilege('anon','sila_private','USAGE') OR has_schema_privilege('authenticated','sila_private','USAGE')
    OR NOT has_schema_privilege(current_user,'sila_private','USAGE')
    OR NOT (has_table_privilege(current_user,'sila_private.sessions','SELECT') AND has_table_privilege(current_user,'sila_private.sessions','INSERT') AND has_table_privilege(current_user,'sila_private.sessions','DELETE'))
    OR NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid='sila_private.sessions'::regclass AND confrelid='public.users'::regclass AND contype='f' AND confdeltype='c' AND convalidated) THEN
    RAISE EXCEPTION 'Session grant or foreign key check failed';
  END IF;
END
$migration$;
COMMIT;
