begin;

-- Images are served from our own server (staticassets.chromastudio.ai) for NEW app versions, while store versions
-- keep reading the original columns, which point back at Supabase Storage (files restored 11 Dec 2026).
-- New columns hold the server URL; the original columns hold the Supabase path/URL exactly as before the move.

alter table public.catalog_drawings   add column if not exists outline_url_server text;
alter table public.catalog_drawings   add column if not exists painted_url_server text;
alter table public.daily_challenges   add column if not exists outline_url_server text;
alter table public.catalog_categories add column if not exists image_url_server  text;
alter table public.event_drawings     add column if not exists outline_url_server text;
alter table public.event_drawings     add column if not exists preview_url_server text;
alter table public.drawing_stories    add column if not exists banner_url_server text;

-- Server links are written by our own tooling; changing them must not invalidate phones' saved catalogs twice,
-- so do the copy + revert with the change-time trigger off and bump updated_at once afterwards (see below).
alter table public.catalog_drawings   disable trigger touch_updated_at;
alter table public.daily_challenges   disable trigger touch_updated_at;
alter table public.catalog_categories disable trigger touch_updated_at;

-- 1) copy the current (server) URLs into the new columns
update public.catalog_drawings   set outline_url_server = outline_path where outline_path like 'https://staticassets.chromastudio.ai/%';
update public.catalog_drawings   set painted_url_server = painted_path where painted_path like 'https://staticassets.chromastudio.ai/%';
update public.daily_challenges   set outline_url_server = outline_path where outline_path like 'https://staticassets.chromastudio.ai/%';
update public.catalog_categories set image_url_server  = image_path  where image_path  like 'https://staticassets.chromastudio.ai/%';
update public.event_drawings     set outline_url_server = outline_url where outline_url like 'https://staticassets.chromastudio.ai/%';
update public.event_drawings     set preview_url_server = preview_url where preview_url like 'https://staticassets.chromastudio.ai/%';
update public.drawing_stories    set banner_url_server  = banner_url  where banner_url  like 'https://staticassets.chromastudio.ai/app-assets/%';

-- 2) original columns back to Supabase Storage, in their original format
--    drawings / painted / daily / categories: short storage path ("drawings/<id>/outline.png")
update public.catalog_drawings   set outline_path = replace(outline_path, 'https://staticassets.chromastudio.ai/app-assets/stylemeup/public/ColorApp/', '')
  where outline_path like 'https://staticassets.chromastudio.ai/app-assets/stylemeup/public/ColorApp/%';
update public.catalog_drawings   set painted_path = replace(painted_path, 'https://staticassets.chromastudio.ai/app-assets/stylemeup/public/ColorApp/', '')
  where painted_path like 'https://staticassets.chromastudio.ai/app-assets/stylemeup/public/ColorApp/%';
update public.daily_challenges   set outline_path = replace(outline_path, 'https://staticassets.chromastudio.ai/app-assets/stylemeup/public/ColorApp/', '')
  where outline_path like 'https://staticassets.chromastudio.ai/app-assets/stylemeup/public/ColorApp/%';
update public.catalog_categories set image_path  = replace(image_path,  'https://staticassets.chromastudio.ai/app-assets/stylemeup/public/ColorApp/', '')
  where image_path  like 'https://staticassets.chromastudio.ai/app-assets/stylemeup/public/ColorApp/%';
--    event drawings + story banners: full public Supabase URL (that is how they were stored before)
update public.event_drawings set outline_url = replace(outline_url, 'https://staticassets.chromastudio.ai/app-assets/stylemeup/public/ColorApp/',
    'https://cjkiqibisvkeqbwyhhcj.supabase.co/storage/v1/object/public/color-catalog/')
  where outline_url like 'https://staticassets.chromastudio.ai/app-assets/stylemeup/public/ColorApp/%';
update public.event_drawings set preview_url = replace(preview_url, 'https://staticassets.chromastudio.ai/app-assets/stylemeup/public/ColorApp/',
    'https://cjkiqibisvkeqbwyhhcj.supabase.co/storage/v1/object/public/color-catalog/')
  where preview_url like 'https://staticassets.chromastudio.ai/app-assets/stylemeup/public/ColorApp/%';
update public.drawing_stories set banner_url = replace(banner_url, 'https://staticassets.chromastudio.ai/app-assets/stylemeup/public/ColorApp/',
    'https://cjkiqibisvkeqbwyhhcj.supabase.co/storage/v1/object/public/color-catalog/')
  where banner_url like 'https://staticassets.chromastudio.ai/app-assets/stylemeup/public/ColorApp/%';

-- One updated_at bump for the rows whose links changed, so phones on the delta-sync build re-check them once.
update public.catalog_drawings   set updated_at = now() where outline_url_server is not null or painted_url_server is not null;
update public.daily_challenges   set updated_at = now() where outline_url_server is not null;
update public.catalog_categories set updated_at = now() where image_url_server is not null;

alter table public.catalog_drawings   enable trigger touch_updated_at;
alter table public.daily_challenges   enable trigger touch_updated_at;
alter table public.catalog_categories enable trigger touch_updated_at;

notify pgrst, 'reload schema';
commit;
