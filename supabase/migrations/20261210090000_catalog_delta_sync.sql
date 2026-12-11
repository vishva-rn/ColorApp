begin;

-- Delta sync for the colour catalog (egress fix, Dec 2026).
-- The app keeps the catalog on the device and asks only for what changed since its last sync.
-- Old app versions keep using get_color_catalog(); nothing here changes it.

-- 1) Change time on every content table the catalog uses.
alter table public.catalog_categories add column if not exists updated_at timestamptz not null default now();
alter table public.daily_challenges   add column if not exists updated_at timestamptz not null default now();
alter table public.catalog_drawings   add column if not exists updated_at timestamptz not null default now();

create index if not exists catalog_categories_updated_at on public.catalog_categories(updated_at);
create index if not exists daily_challenges_updated_at   on public.daily_challenges(updated_at);
create index if not exists catalog_drawings_updated_at   on public.catalog_drawings(updated_at);

-- Bump updated_at only when content really changed. A finished drawing only changes completed_count,
-- which must NOT invalidate every phone's saved copy. Generated columns (region_count, palette_count)
-- are still NULL in a BEFORE trigger's NEW, so they are left out of the comparison too.
create or replace function public.touch_content_updated_at()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
declare
  ignore text[] := array['updated_at', 'completed_count', 'region_count', 'palette_count'];
begin
  if tg_op = 'UPDATE' then
    if (to_jsonb(new) - ignore) = (to_jsonb(old) - ignore) then
      new.updated_at := old.updated_at;
      return new;
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$function$;

drop trigger if exists touch_updated_at on public.catalog_categories;
drop trigger if exists touch_updated_at on public.daily_challenges;
drop trigger if exists touch_updated_at on public.catalog_drawings;
create trigger touch_updated_at before insert or update on public.catalog_categories for each row execute function public.touch_content_updated_at();
create trigger touch_updated_at before insert or update on public.daily_challenges   for each row execute function public.touch_content_updated_at();
create trigger touch_updated_at before insert or update on public.catalog_drawings   for each row execute function public.touch_content_updated_at();

-- 2) Deleted rows, so phones can drop them too.
create table if not exists public.catalog_deletions (
  table_name text not null,
  row_id text not null,
  deleted_at timestamptz not null default now()
);
create index if not exists catalog_deletions_deleted_at on public.catalog_deletions(deleted_at);
alter table public.catalog_deletions enable row level security;
revoke all on public.catalog_deletions from public, anon, authenticated;
grant all on public.catalog_deletions to service_role;

create or replace function public.log_catalog_deletion()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  -- to_jsonb(old) instead of old.<field>: plpgsql resolves record fields even in an untaken CASE branch,
  -- so old.challenge_date would fail on tables that have no such column.
  insert into public.catalog_deletions(table_name, row_id)
  values (tg_table_name, coalesce(to_jsonb(old)->>'id', to_jsonb(old)->>'challenge_date'));
  return old;
end;
$function$;

drop trigger if exists log_deletion on public.catalog_categories;
drop trigger if exists log_deletion on public.daily_challenges;
drop trigger if exists log_deletion on public.catalog_drawings;
create trigger log_deletion after delete on public.catalog_categories for each row execute function public.log_catalog_deletion();
create trigger log_deletion after delete on public.daily_challenges   for each row execute function public.log_catalog_deletion();
create trigger log_deletion after delete on public.catalog_drawings   for each row execute function public.log_catalog_deletion();

-- 3) One call for the app: everything that changed since p_since.
--    p_since null (first launch / reset) or very old -> full snapshot (full = true).
--    Nothing changed -> a ~200-byte reply with empty lists.
create or replace function public.get_catalog_changes(p_since timestamptz default null)
 returns jsonb
 language plpgsql
 stable
 security definer
 set search_path to ''
as $function$
declare
  v_now timestamptz := now();
  v_full boolean := p_since is null or p_since < v_now - interval '45 days' or p_since > v_now + interval '1 day';
  -- 5-minute overlap: a row committed just after the client's last sync is never missed (merging is idempotent).
  v_since timestamptz := case when v_full then '-infinity'::timestamptz else p_since - interval '5 minutes' end;
  -- Daily challenges that entered the client's window since it last synced (the window moves every day).
  v_window_start date := case when v_full then null else (p_since at time zone 'utc')::date + 1 end;
begin
  return jsonb_build_object(
    'server_time', v_now,
    'full', v_full,
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'label', c.label, 'image_path', c.image_path, 'sort_order', c.sort_order)
                       order by c.sort_order, c.id)
      from public.catalog_categories c
      where c.is_published and c.updated_at > v_since
    ), '[]'::jsonb),
    'removed_categories', case when v_full then '[]'::jsonb else coalesce((
      select jsonb_agg(s.id) from (
        select c.id from public.catalog_categories c where not c.is_published and c.updated_at > v_since
        union select d.row_id from public.catalog_deletions d where d.table_name = 'catalog_categories' and d.deleted_at > v_since
      ) s
    ), '[]'::jsonb) end,
    'daily_challenges', coalesce((
      select jsonb_agg(jsonb_build_object(
        'challenge_date', dc.challenge_date, 'title', dc.title,
        'catalog_drawing_id', dc.catalog_drawing_id,
        'outline_path', dc.outline_path,
        'featured_art', case when dc.outline_path is null then dc.featured_art else null end,
        'size', dc.size, 'palette', dc.palette, 'gradients', dc.gradients, 'regions', dc.regions
      ) order by dc.challenge_date)
      from public.daily_challenges dc
      where dc.is_published
        and dc.challenge_date between (current_date - 30) and (current_date + 1)
        and (v_full or dc.updated_at > v_since or dc.challenge_date > v_window_start)
    ), '[]'::jsonb),
    'removed_daily', case when v_full then '[]'::jsonb else coalesce((
      select jsonb_agg(s.id) from (
        select dc.challenge_date::text as id from public.daily_challenges dc where not dc.is_published and dc.updated_at > v_since
        union select d.row_id from public.catalog_deletions d where d.table_name = 'daily_challenges' and d.deleted_at > v_since
      ) s
    ), '[]'::jsonb) end,
    -- Drawings saved on the phone that must be downloaded again when next opened (null = unknown: re-check all).
    'changed_drawings', case when v_full then null else coalesce((
      select jsonb_agg(s.id) from (
        select d.id from public.catalog_drawings d where d.updated_at > v_since
        union select x.row_id from public.catalog_deletions x where x.table_name = 'catalog_drawings' and x.deleted_at > v_since
      ) s
    ), '[]'::jsonb) end
  );
end;
$function$;

revoke all on function public.get_catalog_changes(timestamptz) from public;
grant execute on function public.get_catalog_changes(timestamptz) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
commit;
