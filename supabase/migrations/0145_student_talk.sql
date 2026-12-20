-- «الطالب الذكي» · the conversation (the owner, 20 December 2026): a material made by talking with صادق.
-- The talk's state (its messages, the pages chosen, the latest result) is kept with the material; null = the older
-- step pages. See config/jawad/student-talk.ts and src/lib/jawad/student/talk.ts.
alter table public.student_projects add column if not exists chat jsonb;
