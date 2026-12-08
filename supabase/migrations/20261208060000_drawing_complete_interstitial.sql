insert into public.ad_placements (platform, placement, enabled)
values ('android', 'drawing_complete_interstitial', true), ('ios', 'drawing_complete_interstitial', true)
on conflict (platform, placement) do nothing;
