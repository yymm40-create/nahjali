-- «لأجل المهدي»: «نظام اليوم» — the day as a 24-hour clock, each hour in 60 minutes (the owner, 30 December 2026).
--
-- One small document per person per day (its blocks, the colours of its hours, what was done), and one per person for what repeats.
-- They are read and written whole by their owner only, and checked by the app (cleanDay / cleanRoutine in src/lib/mahdi/day-plan.ts).
-- Until this runs, the app keeps the plan on the person's device. Safe to run twice.

create table if not exists public.mahdi_day_plans (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day date not null,
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 65536),
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);

create table if not exists public.mahdi_day_routines (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 131072),
  updated_at timestamptz not null default now()
);

alter table public.mahdi_day_plans enable row level security;
alter table public.mahdi_day_routines enable row level security;

drop policy if exists "mahdi day plans: own rows" on public.mahdi_day_plans;
create policy "mahdi day plans: own rows" on public.mahdi_day_plans
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "mahdi day routines: own row" on public.mahdi_day_routines;
create policy "mahdi day routines: own row" on public.mahdi_day_routines
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke all on public.mahdi_day_plans from anon;
revoke all on public.mahdi_day_routines from anon;
grant select, insert, update, delete on public.mahdi_day_plans to authenticated;
grant select, insert, update, delete on public.mahdi_day_routines to authenticated;

notify pgrst, 'reload schema';
