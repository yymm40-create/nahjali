-- Kling 4.5 (fal «kling/v4.5-preview») goes live for everyone (the owner's order, 20 December 2026: «واضف كلنق ٤.٥»): the
-- generator in «صناعة الفيديو», and its «اعتمد بـ1080p» (finishing a 480p draft as the same shot), which is started from the
-- draft's own button and is never shown as a card.
insert into public.jawad_generators (id, section_id, enabled)
values ('kling-4.5', 'video', true), ('kling-4.5-final', 'video', true)
on conflict (id) do update set enabled = true, updated_at = now();
