-- MAGI-2.5 (Sand AI): both tools shown to everyone in «صناعة الفيديو» — making a video, and changing or continuing a clip.
-- Live for everyone the day it was added (the owner, 1 January 2027: «رفعه مباشرة»).
insert into public.jawad_generators (id, section_id, enabled)
values ('magi-2-5', 'video', true), ('magi-2-5-edit', 'video', true)
on conflict (id) do update set enabled = true, updated_at = now();
