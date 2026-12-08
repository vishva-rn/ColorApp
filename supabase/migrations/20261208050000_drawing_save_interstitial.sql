insert into public.ad_placements (platform, placement, enabled)
values ('android', 'drawing_save_interstitial', true), ('ios', 'drawing_save_interstitial', true)
on conflict (platform, placement) do nothing;
