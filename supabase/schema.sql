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
  created_at text not null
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
  gallery text default '[]'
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

-- สิทธิ์การเข้าถึงผ่าน API (สำคัญ: ถ้าไม่รันส่วนนี้ REST จะได้ 403)
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant select on all tables in schema public to anon;
grant usage, select on all sequences in schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
