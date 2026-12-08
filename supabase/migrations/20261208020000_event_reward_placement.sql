insert into public.ad_placements (platform, placement, enabled)
values ('android', 'event_drawing_reward', true), ('ios', 'event_drawing_reward', true)
on conflict (platform, placement) do nothing;
