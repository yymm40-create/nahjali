-- Nano Banana 3 and its six tools go live for everyone (the owner's order, 15 December 2026): shown in «الاستوديو الإبداعي»
-- (picture section) with no waiting for the owner to enable them: the main generator, upscale, layers, SVG, cutouts,
-- depth maps and picture-from-a-video.
insert into public.jawad_generators (id, section_id, enabled)
values
  ('google-nano-banana-3', 'images', true),
  ('nb3-upscale', 'images', true),
  ('nb3-layers', 'images', true),
  ('nb3-svg', 'images', true),
  ('nb3-cutout', 'images', true),
  ('nb3-depth', 'images', true),
  ('nb3-video-image', 'images', true)
on conflict (id) do update set enabled = true, updated_at = now();
