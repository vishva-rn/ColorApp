begin;

alter table public.ad_settings
  add column if not exists google_rewarded_interstitial_id text
    check (google_rewarded_interstitial_id ~ '^ca-app-pub-[0-9]+/[0-9]+$'),
  add column if not exists google_native_id text
    check (google_native_id ~ '^ca-app-pub-[0-9]+/[0-9]+$');

-- Replace the original iOS-only Google Ads constraint without relying on its generated name.
do $$
declare item record;
begin
  for item in
    select conname from pg_constraint
    where conrelid = 'public.ad_settings'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%google_ads_enabled%'
  loop
    execute format('alter table public.ad_settings drop constraint %I', item.conname);
  end loop;
end $$;

alter table public.ad_settings add constraint ad_settings_google_units_required check (
  not google_ads_enabled or (
    google_banner_id is not null and google_interstitial_id is not null
    and google_rewarded_id is not null
  )
);

insert into public.ad_settings (
  platform, google_ads_enabled, google_banner_id, google_interstitial_id,
  google_rewarded_id, google_app_open_id, google_rewarded_interstitial_id, google_native_id,
  applovin_banner_id, applovin_interstitial_id, applovin_rewarded_id
) values (
  'android', true,
  'ca-app-pub-1399459842581447/8612502979',
  'ca-app-pub-1399459842581447/7603060676',
  'ca-app-pub-1399459842581447/8265405656',
  'ca-app-pub-1399459842581447/8138568094',
  'ca-app-pub-1399459842581447/1432016955',
  'ca-app-pub-1399459842581447/6526103522',
  '7f197e7357403506', '24a0e175a2a2cbae', '17d77e1933c68a2d'
) on conflict (platform) do update set
  google_ads_enabled = excluded.google_ads_enabled,
  google_banner_id = excluded.google_banner_id,
  google_interstitial_id = excluded.google_interstitial_id,
  google_rewarded_id = excluded.google_rewarded_id,
  google_app_open_id = excluded.google_app_open_id,
  google_rewarded_interstitial_id = excluded.google_rewarded_interstitial_id,
  google_native_id = excluded.google_native_id;

commit;
