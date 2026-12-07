begin;

create table if not exists public.ad_settings (
  platform text primary key check (platform in ('ios', 'android')),
  google_ads_enabled boolean not null default false,
  google_banner_id text,
  google_interstitial_id text,
  google_rewarded_id text,
  google_app_open_id text,
  applovin_banner_id text not null check (applovin_banner_id ~ '^[0-9a-f]{16}$'),
  applovin_interstitial_id text not null check (applovin_interstitial_id ~ '^[0-9a-f]{16}$'),
  applovin_rewarded_id text not null check (applovin_rewarded_id ~ '^[0-9a-f]{16}$'),
  check (not google_ads_enabled or (
    platform = 'ios'
    and google_banner_id is not null
    and google_interstitial_id is not null
    and google_rewarded_id is not null
  )),
  check (google_banner_id ~ '^ca-app-pub-[0-9]+/[0-9]+$'),
  check (google_interstitial_id ~ '^ca-app-pub-[0-9]+/[0-9]+$'),
  check (google_rewarded_id ~ '^ca-app-pub-[0-9]+/[0-9]+$'),
  check (google_app_open_id ~ '^ca-app-pub-[0-9]+/[0-9]+$')
);

alter table public.ad_settings enable row level security;
revoke all on public.ad_settings from public, anon, authenticated;
grant select on public.ad_settings to anon, authenticated;
grant all on public.ad_settings to service_role;

drop policy if exists "Read ad settings" on public.ad_settings;
create policy "Read ad settings" on public.ad_settings
  for select to anon, authenticated using (true);

insert into public.ad_settings (
  platform, google_ads_enabled,
  google_banner_id, google_interstitial_id, google_rewarded_id, google_app_open_id,
  applovin_banner_id, applovin_interstitial_id, applovin_rewarded_id
) values (
  'ios', true,
  'ca-app-pub-1399459842581447/8897559531', 'ca-app-pub-1399459842581447/1154800883',
  'ca-app-pub-1399459842581447/2332151180', 'ca-app-pub-1399459842581447/6079824509',
  '7f52018f5956848b', '891fd5119517c2ff', '366f953240c1a0d1'
), (
  'android', false, null, null, null, null,
  '7f197e7357403506', '24a0e175a2a2cbae', '17d77e1933c68a2d'
) on conflict (platform) do nothing;

commit;
