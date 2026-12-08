insert into public.ad_placements (platform, placement, enabled)
values ('android', 'mystery_drawing_reward', true), ('ios', 'mystery_drawing_reward', true)
on conflict (platform, placement) do nothing;
