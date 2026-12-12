begin;

-- Keep revision metadata out of the public data API; only the RPC can read it.
create table public.colorapp_data_version (
  singleton boolean primary key default true check (singleton),
  catalog bigint not null default 0,
  events bigint not null default 0,
  stories bigint not null default 0,
  ads bigint not null default 0
);
insert into public.colorapp_data_version default values;
alter table public.colorapp_data_version enable row level security;
revoke all on public.colorapp_data_version from public, anon, authenticated, service_role;

-- Increment within the writer's transaction. The row lock serializes increments;
-- rollback discards both the content write and its revision bump.
create function public.bump_colorapp_data_version()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.colorapp_data_version
    set catalog = catalog + case when 'catalog' = any(tg_argv) then 1 else 0 end,
        events = events + case when 'events' = any(tg_argv) then 1 else 0 end,
        stories = stories + case when 'stories' = any(tg_argv) then 1 else 0 end,
        ads = ads + case when 'ads' = any(tg_argv) then 1 else 0 end
    where singleton;
  return null;
end;
$$;
revoke all on function public.bump_colorapp_data_version() from public, anon, authenticated, service_role;

create trigger bump_colorapp_version after insert or update or delete or truncate on public.catalog_categories
  for each statement execute function public.bump_colorapp_data_version('catalog', 'stories');
create trigger bump_colorapp_version after insert or update or delete or truncate on public.catalog_drawings
  for each statement execute function public.bump_colorapp_data_version('catalog');
-- A popularity-only UPDATE doesn't affect the chapter projection or its RLS.
create trigger bump_colorapp_story_drawings after insert or delete or truncate
  or update of id, title, category_id, is_published, outline_path, outline_url_server, regions on public.catalog_drawings
  for each statement execute function public.bump_colorapp_data_version('stories');
create trigger bump_colorapp_version after insert or update or delete or truncate on public.catalog_drawing_categories
  for each statement execute function public.bump_colorapp_data_version('catalog');
create trigger bump_colorapp_version after insert or update or delete or truncate on public.daily_challenges
  for each statement execute function public.bump_colorapp_data_version('catalog');
create trigger bump_colorapp_version after insert or update or delete or truncate on public.catalog_drawing_completions
  for each statement execute function public.bump_colorapp_data_version('catalog');

create trigger bump_colorapp_version after insert or update or delete or truncate on public.coloring_events
  for each statement execute function public.bump_colorapp_data_version('events');
create trigger bump_colorapp_version after insert or update or delete or truncate on public.event_drawings
  for each statement execute function public.bump_colorapp_data_version('events');

create trigger bump_colorapp_version after insert or update or delete or truncate on public.drawing_stories
  for each statement execute function public.bump_colorapp_data_version('stories');
-- Story assignments also control which drawings the canvas includes, even for drafts.
create trigger bump_colorapp_version after insert or update or delete or truncate on public.drawing_story_pages
  for each statement execute function public.bump_colorapp_data_version('catalog', 'stories');

create trigger bump_colorapp_version after insert or update or delete or truncate on public.ad_settings
  for each statement execute function public.bump_colorapp_data_version('ads');
create trigger bump_colorapp_version after insert or update or delete or truncate on public.ad_placements
  for each statement execute function public.bump_colorapp_data_version('ads');

create function public.get_colorapp_data_version()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    -- Use the same effective date as get_catalog_changes' daily window.
    'catalog', v.catalog::text || ':' || to_char(current_date, 'YYYY-MM-DD'),
    -- The public event set can change without writes. Match event RLS explicitly
    -- (the definer bypasses it) and hash only currently visible event IDs.
    'events', v.events::text || ':' || (
      select encode(sha256(convert_to(coalesce(jsonb_agg(e.id order by e.id), '[]'::jsonb)::text, 'UTF8')), 'hex')
      from public.coloring_events e
      where e.is_published and (e.starts_at is null or e.starts_at <= now())
                           and (e.ends_at is null or e.ends_at > now())
    ),
    'stories', v.stories::text,
    'ads', v.ads::text
  )
  from public.colorapp_data_version v where v.singleton;
$$;
revoke all on function public.get_colorapp_data_version() from public;
grant execute on function public.get_colorapp_data_version() to anon, authenticated, service_role;

notify pgrst, 'reload schema';
commit;
