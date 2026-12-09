begin;

create table public.drawing_stories (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9_-]*$'),
  title text not null check (length(trim(title)) > 0),
  description text not null default '',
  banner_url text not null check (banner_url ~ '^https://'),
  sort_order integer not null default 0,
  is_published boolean not null default false
);

create table public.drawing_story_pages (
  story_id text not null references public.drawing_stories(id) on delete cascade,
  position integer not null check (position > 0),
  drawing_id text not null references public.catalog_drawings(id) on delete restrict,
  title text not null default '',
  caption text not null default '',
  is_published boolean not null default false,
  primary key (story_id, position),
  unique (story_id, drawing_id)
);
create index drawing_story_pages_drawing on public.drawing_story_pages(drawing_id);

alter table public.drawing_stories enable row level security;
alter table public.drawing_story_pages enable row level security;
revoke all on public.drawing_stories, public.drawing_story_pages from public, anon, authenticated;
grant select on public.drawing_stories, public.drawing_story_pages to anon, authenticated;
grant all on public.drawing_stories, public.drawing_story_pages to service_role;

create policy "Read published drawing stories" on public.drawing_stories
  for select to anon, authenticated using (is_published);
create policy "Read published story pages" on public.drawing_story_pages
  for select to anon, authenticated using (
    is_published
    and exists (select 1 from public.drawing_stories s where s.id = story_id)
    and exists (select 1 from public.catalog_drawings d where d.id = drawing_id)
  );

-- Keep lists light: return region IDs for exact progress, never SVG paths or palettes.
-- Invoker security applies the underlying story, drawing, and category RLS policies.
create view public.drawing_story_chapters with (security_invoker = true) as
select p.story_id, p.position, p.drawing_id,
  coalesce(nullif(trim(p.title), ''), d.title) as title,
  p.caption, d.outline_path,
  coalesce((select jsonb_agg(r.value->>'id')
    from jsonb_array_elements(d.regions) as r(value)), '[]'::jsonb) as region_ids
from public.drawing_story_pages p
join public.catalog_drawings d on d.id = p.drawing_id
where p.is_published and d.is_published;
revoke all on public.drawing_story_chapters from public;
grant select on public.drawing_story_chapters to anon, authenticated, service_role;

notify pgrst, 'reload schema';
commit;
