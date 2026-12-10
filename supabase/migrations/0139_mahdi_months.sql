-- «لأجل المهدي»: «الأشهر الثلاثة» (رجب، ثم شعبان وشهر رمضان) — the person's plan for a season.
--
-- One row per person per season (e.g. 'rajab-1448'): the deeds picked, the chosen numbers, the habits made from them, the
-- month counters, what was ticked night by night and day by day, the days fasted, and the person's own crescent shift.
-- Until this runs, the branch keeps the plan on the person's device (the API answers {ready:false}); the habits made from
-- it are ordinary habits and need nothing here. Safe to run twice.

create table if not exists public.mahdi_months (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  season text not null check (char_length(season) between 3 and 40),
  plan jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, season)
);

alter table public.mahdi_months enable row level security;
drop policy if exists "mahdi months: own rows" on public.mahdi_months;
create policy "mahdi months: own rows" on public.mahdi_months
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke all on public.mahdi_months from anon;
grant select, insert, update, delete on public.mahdi_months to authenticated;

notify pgrst, 'reload schema';
