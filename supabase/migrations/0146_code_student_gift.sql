-- «الأكواد»: a FREE LIMIT inside «الطالب الذكي» only, for whoever enters the code (once per account).
-- student_gift_halalas: how much of the section's own prices is free for that person (halalas; 0 = none). It is spent
-- before the wallet, and only while the code opens for them: `valid_hours` counts each person's hours from their own
-- entry, `expires_at` ends it for everyone at one moment. What is left at the end is gone (nothing enters the wallet).
-- What was used is read from site_free_usage (0085), whose index (user_id, created_at) serves the sum.
-- Run once in Supabase: Dashboard → SQL Editor → paste → Run (after 0085). Safe to run again.
alter table public.site_codes add column if not exists student_gift_halalas integer not null default 0 check (student_gift_halalas between 0 and 100000);
