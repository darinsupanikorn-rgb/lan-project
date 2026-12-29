-- 2026-12-29: ปิดสิทธิ์และตรวจสอบสิทธิ์ตารางที่เพิ่มใหม่ทั้งหมด (4 ตารางวันที่ 2026-12-19 + ตาราง feedback)
-- รันซ้ำได้ปลอดภัย (Idempotent) บน Supabase SQL Editor

BEGIN;
SET LOCAL lock_timeout = '10s';

DO $lockdown$
DECLARE
  name text;
  rel regclass;
  cols text;
  seq regclass;
  role_name text;
BEGIN
  FOREACH name IN ARRAY ARRAY[
    'comment_likes',
    'game_sessions',
    'login_attempts',
    'project_ping_dedupes',
    'feedback'
  ] LOOP
    IF to_regclass(format('public.%I', name)) IS NULL THEN
      CONTINUE;
    END IF;
    rel := format('public.%I', name)::regclass;
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', rel);
    EXECUTE format('REVOKE ALL ON TABLE %s FROM PUBLIC, anon, authenticated', rel);
    SELECT string_agg(quote_ident(attname), ',') INTO cols
    FROM pg_attribute
    WHERE attrelid = rel AND attnum > 0 AND NOT attisdropped;
    IF cols IS NOT NULL THEN
      EXECUTE format('REVOKE ALL (%s) ON TABLE %s FROM PUBLIC, anon, authenticated', cols, rel);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      EXECUTE format('GRANT ALL ON TABLE %s TO service_role', rel);
    END IF;

    FOR seq IN
      SELECT objid::regclass
      FROM pg_depend d
      JOIN pg_class c ON c.oid = d.objid
      WHERE d.classid = 'pg_class'::regclass
        AND d.refclassid = 'pg_class'::regclass
        AND refobjid = rel
        AND c.relkind = 'S'
        AND deptype IN ('a', 'i')
    LOOP
      EXECUTE format('REVOKE ALL ON SEQUENCE %s FROM PUBLIC, anon, authenticated', seq);
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
        EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE %s TO service_role', seq);
      END IF;
      IF has_sequence_privilege('anon', seq, 'SELECT,UPDATE,USAGE')
         OR has_sequence_privilege('authenticated', seq, 'SELECT,UPDATE,USAGE') THEN
        RAISE EXCEPTION 'Unexpected sequence access for %', seq;
      END IF;
    END LOOP;
  END LOOP;

  -- ตรวจยืนยันทุกตารางใน public ว่า anon และ authenticated ไม่มีสิทธิ์ทั้งระดับตารางและคอลัมน์
  FOR rel IN
    SELECT c.oid::regclass
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r'
  LOOP
    FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
        IF has_table_privilege(role_name, rel, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
           OR has_any_column_privilege(role_name, rel, 'SELECT,INSERT,UPDATE,REFERENCES') THEN
          RAISE EXCEPTION 'Client role % still has privileges on %', role_name, rel;
        END IF;
      END IF;
    END LOOP;
  END LOOP;
END
$lockdown$;

COMMIT;

-- คำสั่งตรวจสอบตามคอมเมนต์รีวิว (ต้องเห็น can_select = false และ can_write = false สำหรับ anon และ authenticated ทุกแถว)
SELECT c.relname, r.rolname,
       has_table_privilege(r.rolname, c.oid, 'SELECT') AS can_select,
       has_table_privilege(r.rolname, c.oid, 'INSERT,UPDATE,DELETE') AS can_write
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
JOIN pg_roles r ON r.rolname IN ('anon', 'authenticated', 'service_role')
WHERE n.nspname = 'public' AND c.relkind = 'r'
ORDER BY 1, 2;
