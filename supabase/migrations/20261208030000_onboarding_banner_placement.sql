insert into public.ad_placements (platform, placement, enabled)
values ('android', 'onboarding_category_banner', true), ('ios', 'onboarding_category_banner', true)
on conflict (platform, placement) do nothing;
