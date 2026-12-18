-- Meta Muse Video 2 goes live for everyone the day it was added (the owner's order, 18 December 2026): both tools shown in
-- «صناعة الفيديو» — making a video, and changing or continuing a clip.
insert into public.jawad_generators (id, section_id, enabled)
values ('muse-video-2', 'video', true), ('muse-video-2-edit', 'video', true)
on conflict (id) do update set enabled = true, updated_at = now();
