-- «لأجل المهدي» · «المهدي تيوب» (the owner, 10 December 2026): clips and lectures inside the app. For now only the owner
-- adds, and what he adds is there for every member.
--   · A short clip is at most 3 minutes and a long one at most one hour. Anything longer is split into PARTS under one
--     PROJECT. The split is virtual: a part is a stretch (from a second to a second) of the same source — a YouTube
--     video or a file in the private «mahdi-media» storage under tube/ — so nothing is ever re-encoded.
--   · mahdi_tube_projects — the added video (title, kind, speaker, a free topic tag, its source and length).
--   · mahdi_tube_videos   — its parts (number, name, start and end second, «أهم اللحظات»).
--   · mahdi_tube_progress — each member's own place in a part: where they stopped, finished or not, kept or not.
-- Members only read what is published; there is no insert/update/delete policy on the first two tables: the owner's
-- pages write through the site's server (service role) after it checks that the account is an owner's.
-- Before this runs the app keeps working: «المهدي تيوب» says «قريبًا», and the owner sees that this file has not run.
-- Run in Supabase: Dashboard → SQL Editor → paste → Run. Safe to run twice.

create table if not exists public.mahdi_tube_projects (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  about text not null default '' check (char_length(about) <= 1000),
  kind text not null check (kind in ('short', 'long')),
  speaker text not null default '' check (char_length(speaker) <= 60),
  -- a free tag (e.g. 'rajab'), so another section of the app can list its own clips
  topic text not null default '' check (char_length(topic) <= 40),
  source text not null check (source in ('youtube', 'file')),
  youtube_id text check (youtube_id is null or youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
  file_path text check (file_path is null or file_path ~ '^tube/[0-9a-f-]{36}\.(mp4|mov|webm)$'),
  duration_sec integer not null check (duration_sec between 1 and 43200),
  cover_path text check (cover_path is null or cover_path ~ '^tube/[0-9a-f-]{36}\.jpg$'),
  published boolean not null default true,
  sort_order integer not null default 0,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  -- a source is exactly what its kind says
  check ((source = 'youtube' and youtube_id is not null and file_path is null) or (source = 'file' and file_path is not null and youtube_id is null))
);
-- the list every member opens: published ones, in the owner's order, the newest first
create index if not exists mahdi_tube_projects_list_idx on public.mahdi_tube_projects (sort_order, created_at desc) where published;
create index if not exists mahdi_tube_projects_created_by_idx on public.mahdi_tube_projects (created_by);

create table if not exists public.mahdi_tube_videos (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.mahdi_tube_projects (id) on delete cascade,
  part_no integer not null check (part_no between 1 and 200),
  -- empty = «الجزء n من m»
  title text not null default '' check (char_length(title) <= 120),
  start_sec integer not null check (start_sec >= 0),
  end_sec integer not null,
  -- «أهم اللحظات»: [{ "at": seconds of the source, "text": "…" }]
  points jsonb not null default '[]'::jsonb check (jsonb_typeof(points) = 'array'),
  check (end_sec > start_sec),
  -- the longest part of any kind is one hour (the 3 minutes of «القصار» are checked by the site, which knows the kind)
  check (end_sec - start_sec <= 3600),
  -- also the index of the foreign key (project_id comes first)
  unique (project_id, part_no)
);

create table if not exists public.mahdi_tube_progress (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  video_id uuid not null references public.mahdi_tube_videos (id) on delete cascade,
  position_sec integer not null default 0 check (position_sec between 0 and 43200),
  done boolean not null default false,
  saved boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, video_id)
);
-- the primary key starts with user_id; deleting a part looks its rows up by video_id
create index if not exists mahdi_tube_progress_video_idx on public.mahdi_tube_progress (video_id);

alter table public.mahdi_tube_projects enable row level security;
alter table public.mahdi_tube_videos enable row level security;
alter table public.mahdi_tube_progress enable row level security;

-- every signed-in member reads what is published (nothing else: no insert, update or delete policy)
drop policy if exists "mahdi tube projects: read published" on public.mahdi_tube_projects;
create policy "mahdi tube projects: read published" on public.mahdi_tube_projects
  for select to authenticated using (published);

drop policy if exists "mahdi tube videos: read published" on public.mahdi_tube_videos;
create policy "mahdi tube videos: read published" on public.mahdi_tube_videos
  for select to authenticated
  using (exists (select 1 from public.mahdi_tube_projects p where p.id = project_id and p.published));

-- my own place in each part, and nobody else's
drop policy if exists "mahdi tube progress: own rows" on public.mahdi_tube_progress;
create policy "mahdi tube progress: own rows" on public.mahdi_tube_progress
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke all on public.mahdi_tube_projects from anon, authenticated;
revoke all on public.mahdi_tube_videos from anon, authenticated;
revoke all on public.mahdi_tube_progress from anon;
grant select on public.mahdi_tube_projects to authenticated;
grant select on public.mahdi_tube_videos to authenticated;
grant select, insert, update, delete on public.mahdi_tube_progress to authenticated;

notify pgrst, 'reload schema';
