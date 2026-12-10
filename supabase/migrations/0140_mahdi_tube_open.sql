-- «لأجل المهدي» · «المهدي تيوب» open to everyone (the owner, 11 December 2026: «حط عدد مشاهدات، والكل يحق له يرفع
-- مقاطع»). Needs 0138.
--   · mahdi_tube_projects.views — how many times a project was watched: once per person per project per day
--     (mahdi_tube_views keeps who counted on which day; the function mahdi_tube_view adds a view only once).
--   · mahdi_tube_reports — «بلّغ»: one report per person per project, with a short reason. Five reports hide the project
--     (published = false) until the owner looks.
-- Members add, edit and delete their own projects through the site's server (service role) after it checks the account;
-- the tables still have no write policy for members.
-- Before this runs: every member can already add clips (that needs only 0138); the view count shows nothing and is not
-- counted, and «بلّغ» answers that reports are not ready yet. Nothing breaks.
-- Run in Supabase: Dashboard → SQL Editor → paste → Run. Safe to run twice.

alter table public.mahdi_tube_projects add column if not exists views bigint not null default 0;

-- «الأكثر مشاهدة»
create index if not exists mahdi_tube_projects_views_idx on public.mahdi_tube_projects (views desc) where published;
-- a member's daily limit counts their projects of the last 24 hours
create index if not exists mahdi_tube_projects_by_day_idx on public.mahdi_tube_projects (created_by, created_at desc);

create table if not exists public.mahdi_tube_views (
  project_id uuid not null references public.mahdi_tube_projects (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  primary key (project_id, user_id, day)
);
-- the primary key starts with project_id; deleting an account looks its rows up by user_id
create index if not exists mahdi_tube_views_user_idx on public.mahdi_tube_views (user_id);

create table if not exists public.mahdi_tube_reports (
  project_id uuid not null references public.mahdi_tube_projects (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  reason text not null default '' check (char_length(reason) <= 200),
  created_at timestamptz not null default now(),
  primary key (project_id, user_id)
);
create index if not exists mahdi_tube_reports_user_idx on public.mahdi_tube_reports (user_id);

-- only the site's server (service role) reads and writes these two: no policies
alter table public.mahdi_tube_views enable row level security;
alter table public.mahdi_tube_reports enable row level security;
revoke all on public.mahdi_tube_views from anon, authenticated;
revoke all on public.mahdi_tube_reports from anon, authenticated;

-- One view of a published project by a person on a day: counted the first time only. Returns the project's views
-- (null when the project is not there or hidden).
create or replace function public.mahdi_tube_view(p_project uuid, p_user uuid, p_day date)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  n bigint;
begin
  if not exists (select 1 from public.mahdi_tube_projects where id = p_project and published) then
    return null;
  end if;
  insert into public.mahdi_tube_views (project_id, user_id, day) values (p_project, p_user, p_day)
    on conflict do nothing;
  if found then
    update public.mahdi_tube_projects set views = views + 1 where id = p_project returning views into n;
  else
    select views into n from public.mahdi_tube_projects where id = p_project;
  end if;
  return n;
end;
$$;

revoke execute on function public.mahdi_tube_view(uuid, uuid, date) from public, anon, authenticated;
grant execute on function public.mahdi_tube_view(uuid, uuid, date) to service_role;

notify pgrst, 'reload schema';
