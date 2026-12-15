-- PixVerse V7 goes live for everyone the day it was added (the owner's order, 15 December 2026): shown in «صناعة الفيديو».
insert into public.jawad_generators (id, section_id, enabled)
values ('pixverse-v7', 'video', true)
on conflict (id) do update set enabled = true, updated_at = now();
