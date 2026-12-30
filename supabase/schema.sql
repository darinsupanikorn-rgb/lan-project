-- Lan Project → Supabase/Postgres schema
-- ใช้ชื่อคอลัมน์และชนิดข้อมูลให้ตรงกับ SQLite เดิม (text/integer) เพื่อย้ายโค้ดได้ตรงที่สุด

create table if not exists public.users (
  id text primary key,
  username text unique not null,
  name text not null,
  initial text not null,
  bio text default '',
  skills text default '[]',
  links text default '[]',
  avatar_a text default '#1a6ef5',
  avatar_b text default '#0f9d58',
  verified integer default 0,
  email text default '',
  phone text default '',
  password_hash text default '',
  twofa integer default 0,
  social_google integer default 0,
  social_line integer default 0,
  notify_email integer default 1,
  notify_system integer default 1,
  notify_app integer default 1,
  lang text default 'th',
  timezone text default 'Asia/Bangkok',
  theme text default 'system',
  visibility text default 'public',
  cookies_ok integer default 1,
  notif_seen_at text default '',
  role text default '',
  track text default '',
  age integer default 0,
  avatar_url text default '',
  cover_url text default '',
  username_changed_at text default '',
  created_at text not null,
  reset_token_hash text,
  reset_expires_at timestamptz,
  -- cursor ของอีเมลสรุปการแจ้งเตือนรายวัน (ISO time) — ส่งแล้วอัปเดตเพื่อกันส่งซ้ำ
  digest_sent_at text,
  -- เวลาที่รอบ digest ล่าสุดสแกนผู้ใช้นี้ (ISO time) — ใช้หมุนเวียนคิวไม่ให้คนไม่มี event แย่งคิว
  digest_checked_at text
);

create table if not exists public.projects (
  id text primary key,
  slug text unique not null,
  author_id text not null references public.users (id),
  title text not null,
  tagline text not null,
  description text default '',
  problem text default '',
  category text not null,
  status text not null default 'live',
  free integer not null default 1,
  emoji text default '',
  gradient text default 'g1',
  published_at text not null,
  updated_at text not null,
  pinned integer default 0,
  tech text default '[]',
  features text default '[]',
  views integer default 0,
  verified_at text default '',
  cover_url text default '',
  video_url text default '',
  gallery text default '[]',
  link_status text default 'unknown',
  link_checked_at timestamptz,
  moderation_status text default 'approved'
);

create table if not exists public.project_links (
  id bigserial primary key,
  project_id text not null references public.projects (id),
  kind text not null,
  label text,
  href text
);

create table if not exists public.likes (
  user_id text not null references public.users (id),
  project_id text not null references public.projects (id),
  created_at text not null,
  primary key (user_id, project_id)
);

create table if not exists public.comments (
  id text primary key,
  project_id text not null references public.projects (id),
  user_id text not null references public.users (id),
  parent_id text,
  body text not null,
  created_at text not null
);

create table if not exists public.follows (
  follower_id text not null references public.users (id),
  following_id text not null references public.users (id),
  created_at text not null,
  primary key (follower_id, following_id)
);

create table if not exists public.messages (
  id text primary key,
  from_id text not null references public.users (id),
  to_id text not null references public.users (id),
  body text not null,
  created_at text not null,
  read_at text
);

create table if not exists public.reports (
  id text primary key,
  target_type text not null,
  target_id text not null,
  reporter_id text,
  reason text not null,
  detail text default '',
  status text not null default 'open',
  created_at text not null
);

create table if not exists public.news (
  id text primary key,
  week text not null,
  published_at text not null,
  tag text default '',
  title text not null,
  body text default '',
  href text default ''
);

create table if not exists public.games (
  id text primary key,
  week text unique not null,
  project_id text not null references public.projects (id),
  created_at text not null
);

create table if not exists public.game_entries (
  id text primary key,
  game_id text not null references public.games (id),
  project_id text not null references public.projects (id),
  user_id text not null references public.users (id),
  created_at text not null,
  unique (game_id, project_id)
);

create table if not exists public.game_votes (
  game_id text not null references public.games (id),
  voter_id text not null references public.users (id),
  entry_id text not null references public.game_entries (id),
  created_at text not null,
  primary key (game_id, voter_id)
);

create table if not exists public.game_plays (
  game_id text not null references public.games (id),
  user_id text not null references public.users (id),
  wins integer not null default 0,
  score integer not null default 0,
  note text default '',
  created_at text not null,
  updated_at text not null,
  primary key (game_id, user_id)
);

create table if not exists public.game_sessions (
  id text primary key,
  token_hash text not null unique,
  user_id text not null references public.users (id) on delete cascade,
  game_id text not null references public.games (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  consumed_at timestamptz
);

create table if not exists public.profile_ratings (
  rater_id text not null references public.users (id),
  target_id text not null references public.users (id),
  stars integer not null,
  created_at text not null,
  primary key (rater_id, target_id)
);

create table if not exists public.ai_messages (
  id text primary key,
  user_id text not null references public.users (id),
  role text not null,
  body text not null,
  meta text default '{}',
  created_at text not null
);

create table if not exists public.forks (
  user_id text not null references public.users (id),
  project_id text not null references public.projects (id),
  created_at text not null,
  primary key (user_id, project_id)
);

-- indexes
create index if not exists idx_projects_author on public.projects (author_id);
create index if not exists idx_projects_category on public.projects (category);
create index if not exists idx_projects_published on public.projects (published_at desc);
create index if not exists idx_likes_project on public.likes (project_id);
create index if not exists idx_comments_project on public.comments (project_id, created_at);
create index if not exists idx_follows_following on public.follows (following_id);
create index if not exists idx_messages_pair on public.messages (from_id, to_id, created_at);
create index if not exists idx_reports_status on public.reports (status, created_at desc);
create index if not exists idx_news_week on public.news (week, published_at desc);
create index if not exists idx_game_entries_game on public.game_entries (game_id);
create index if not exists idx_game_plays_score on public.game_plays (game_id, wins desc, score desc);
create index if not exists idx_profile_ratings_target on public.profile_ratings (target_id);
create index if not exists idx_ai_messages_user on public.ai_messages (user_id, created_at);
create index if not exists idx_forks_project on public.forks (project_id);
create index if not exists idx_forks_user on public.forks (user_id, created_at desc);

-- Supabase may grant client roles privileges at creation time. Strip those defaults
-- for these application objects only. Offline import tools use service_role.
DO $$ DECLARE name text; BEGIN
  FOREACH name IN ARRAY ARRAY['users','projects','project_links','likes','comments','follows',
    'messages','reports','news','games','game_entries','game_votes','game_plays',
    'profile_ratings','ai_messages','forks'] LOOP
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated',name);
    EXECUTE format('GRANT ALL ON public.%I TO service_role',name);
  END LOOP;
END $$;
revoke all on sequence public.project_links_id_seq from public, anon, authenticated;
grant usage, select on sequence public.project_links_id_seq to service_role;

-- ---- เพิ่ม 2026-12-19: กันยอดซ้ำ / จำกัดครั้งล็อกอินผิด / หัวใจคอมเมนต์ ----
CREATE TABLE IF NOT EXISTS public.project_ping_dedupes (
  project_id text NOT NULL,
  viewer_key text NOT NULL,
  kind text NOT NULL,
  day date NOT NULL,
  PRIMARY KEY (project_id, viewer_key, kind, day)
);

CREATE TABLE IF NOT EXISTS public.login_attempts (
  id bigserial PRIMARY KEY,
  key_hash text NOT NULL,
  kind text NOT NULL,
  ts timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS login_attempts_key_ts ON public.login_attempts (key_hash, kind, ts);

CREATE TABLE IF NOT EXISTS public.comment_likes (
  comment_id text NOT NULL,
  user_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (comment_id, user_id)
);

-- ---- 2026-12-19: เติมตารางที่ขาด (schema drift) ----
-- ตารางกลุ่มนี้มีอยู่ใน DB จริงเท่านั้น และ lockdown-app-tables.sql อ้างเป็น regclass
-- ถ้าไม่สร้างใน schema.sql การ bootstrap ใหม่จะพังทันทีที่รัน lockdown

CREATE TABLE IF NOT EXISTS public.onboarding (
  user_id text PRIMARY KEY REFERENCES public.users (id) ON DELETE CASCADE,
  age integer DEFAULT 0,
  audience text DEFAULT 'other',
  study_level text DEFAULT '',
  interests text DEFAULT '[]',
  work_style text DEFAULT '[]',
  done integer DEFAULT 0,
  created_at text DEFAULT '',
  updated_at text DEFAULT ''
);

CREATE TABLE IF NOT EXISTS public.blocks (
  blocker_id text NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  blocked_id text NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  created_at text DEFAULT '',
  PRIMARY KEY (blocker_id, blocked_id)
);

CREATE TABLE IF NOT EXISTS public.profile_reviews (
  id text PRIMARY KEY,
  target_id text NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  author_id text NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  stars integer DEFAULT 5,
  body text DEFAULT '',
  image_url text DEFAULT '',
  created_at text DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_profile_reviews_target ON public.profile_reviews (target_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.market_items (
  id text PRIMARY KEY,
  seller_id text NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  buyer_id text REFERENCES public.users (id) ON DELETE SET NULL,
  title text NOT NULL,
  category text DEFAULT '',
  price integer DEFAULT 0,
  item_condition text DEFAULT '',
  description text DEFAULT '',
  status text DEFAULT 'available',
  created_at text DEFAULT ''
);

CREATE TABLE IF NOT EXISTS public.gc_posts (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  body text NOT NULL,
  game text DEFAULT '',
  created_at text DEFAULT ''
);

CREATE TABLE IF NOT EXISTS public.gc_comments (
  id text PRIMARY KEY,
  post_id text NOT NULL REFERENCES public.gc_posts (id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  body text NOT NULL,
  created_at text DEFAULT ''
);

CREATE TABLE IF NOT EXISTS public.gc_likes (
  post_id text NOT NULL REFERENCES public.gc_posts (id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  created_at text DEFAULT '',
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.mb_rooms (
  id text PRIMARY KEY,
  code text UNIQUE NOT NULL,
  difficulty text DEFAULT 'medium',
  seed bigint DEFAULT 0,
  host_id text NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  guest_id text REFERENCES public.users (id) ON DELETE SET NULL,
  status text DEFAULT 'waiting',
  starts_at text,
  ends_at text,
  created_at text DEFAULT ''
);

CREATE TABLE IF NOT EXISTS public.mb_scores (
  room_id text NOT NULL REFERENCES public.mb_rooms (id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  score integer DEFAULT 0,
  correct integer DEFAULT 0,
  finished_at text,
  PRIMARY KEY (room_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.study_tasks (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  title text NOT NULL,
  subject text DEFAULT '',
  due text DEFAULT '',
  minutes integer DEFAULT 30,
  done integer DEFAULT 0,
  created_at text DEFAULT ''
);

CREATE TABLE IF NOT EXISTS public.period_logs (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  start_date text NOT NULL,
  note text DEFAULT '',
  created_at text DEFAULT ''
);

CREATE TABLE IF NOT EXISTS public.rr_rooms (
  id text PRIMARY KEY,
  name text NOT NULL,
  capacity integer DEFAULT 4,
  price integer DEFAULT 0,
  note text DEFAULT '',
  created_by text REFERENCES public.users (id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS public.rr_bookings (
  id text PRIMARY KEY,
  room_id text NOT NULL REFERENCES public.rr_rooms (id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  band text DEFAULT '',
  date text NOT NULL,
  hour integer NOT NULL,
  price integer DEFAULT 0,
  paid integer DEFAULT 0,
  created_at text DEFAULT '',
  UNIQUE (room_id, date, hour)
);

-- ไม่มีโค้ดปัจจุบันอ้างถึงแล้ว แต่ยังอยู่ใน DB จริงและ lockdown ต้องมี regclass
-- (คอลัมน์สร้างจากชื่อที่ปรากฏในระบบเดิม — ตรวจกับ DB จริงก่อนใช้ข้อมูล)
CREATE TABLE IF NOT EXISTS public.mt_goal (
  id text PRIMARY KEY,
  user_id text REFERENCES public.users (id) ON DELETE CASCADE,
  title text DEFAULT '',
  target integer DEFAULT 0,
  created_at text DEFAULT ''
);

CREATE TABLE IF NOT EXISTS public.mt_tx (
  id text PRIMARY KEY,
  user_id text REFERENCES public.users (id) ON DELETE CASCADE,
  amount integer DEFAULT 0,
  note text DEFAULT '',
  created_at text DEFAULT ''
);

-- ---- 2026-12-22: กล่องความคิดเห็น (site feedback) — sync กับ 2026-12-22-feedback.sql ----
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

-- plays ถูกใช้ใน actions.ts (ping play) และ queries.ts (SUM(plays))
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS plays integer DEFAULT 0;

-- ตารางที่เพิ่มทีหลัง revoke block ข้างบน (รวมตารางใหม่ทั้งหมด) + sequence ของ login_attempts
DO $$ DECLARE name text; BEGIN
  FOREACH name IN ARRAY ARRAY['onboarding','blocks','profile_reviews','market_items',
    'gc_posts','gc_comments','gc_likes','mb_rooms','mb_scores','study_tasks','period_logs',
    'rr_rooms','rr_bookings','mt_goal','mt_tx','feedback',
    'project_ping_dedupes','login_attempts','comment_likes','game_sessions'] LOOP
    IF to_regclass(format('public.%I',name)) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated',name);
      EXECUTE format('GRANT ALL ON public.%I TO service_role',name);
    END IF;
  END LOOP;
END $$;
REVOKE ALL ON SEQUENCE public.login_attempts_id_seq FROM PUBLIC, anon, authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.login_attempts_id_seq TO service_role;

-- ---- 2026-12-19: defense-in-depth เปิด RLS ทุกตาราง public ----
-- แอปเชื่อมต่อด้วย role เจ้าของ (postgres) ซึ่งข้าม RLS อยู่แล้ว; anon/authenticated
-- ยังไม่มี grant จึงยังถูกปฏิเสธ (401) เหมือนเดิม แต่ถ้า grant หลุดในอนาคต RLS จะกันข้อมูลไว้
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', r.tablename);
  END LOOP;
END $$;

-- ---- 2026-12-20: Unique Indexes & Performance Indexes (Backend Hardening) ----
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_lower_username
  ON public.users (lower(username));
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_lower_email
  ON public.users (lower(email)) WHERE email <> '';
CREATE UNIQUE INDEX IF NOT EXISTS idx_project_links_project_kind
  ON public.project_links (project_id, kind);
CREATE UNIQUE INDEX IF NOT EXISTS idx_reports_unique_user_reporter
  ON public.reports (target_id, reporter_id)
  WHERE target_type = 'user' AND reporter_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_reports_unique_open_project_reporter
  ON public.reports (target_id, reporter_id)
  WHERE target_type = 'project' AND status = 'open' AND reporter_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_game_sessions_user_game_active
  ON public.game_sessions (user_id, game_id, expires_at) WHERE consumed_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_messages_to_unread
  ON public.messages (to_id) WHERE read_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_projects_approved_pub
  ON public.projects (moderation_status, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_likes_project_created
  ON public.likes (project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_follows_following_created
  ON public.follows (following_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_comment_likes_comment
  ON public.comment_likes (comment_id);

-- ---- 2026-12-22/26: notification digest indexes ----
CREATE INDEX IF NOT EXISTS idx_users_digest_sent_at
  ON public.users (digest_sent_at)
  WHERE digest_sent_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_users_digest_checked_at
  ON public.users (digest_checked_at ASC NULLS FIRST, id ASC);

-- ---- 2026-12-30: automatic translations ----
CREATE TABLE IF NOT EXISTS public.translations (
  key text PRIMARY KEY,
  lang text NOT NULL CHECK (lang IN ('th', 'en')),
  text text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_translations_created_at ON public.translations (created_at);
ALTER TABLE public.translations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.translations FROM PUBLIC, anon, authenticated;
