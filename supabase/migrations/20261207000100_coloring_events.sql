begin;

create table if not exists public.coloring_events (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9_-]*$'),
  title text not null check (length(trim(title)) > 0),
  description text not null default '',
  banner_url text not null check (banner_url ~ '^https://'),
  button_text text not null default 'Explore',
  starts_at timestamptz,
  ends_at timestamptz,
  is_published boolean not null default false,
  sort_order integer not null default 0,
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);

create table if not exists public.event_drawings (
  id text primary key check (id ~ '^event-[a-z0-9][a-z0-9_-]*$'),
  event_id text not null references public.coloring_events(id) on delete cascade,
  title text not null check (length(trim(title)) > 0),
  preview_url text check (preview_url ~ '^https://'),
  outline_url text check (outline_url ~ '^https://'),
  size numeric not null default 1024 check (size > 0),
  line_width numeric check (line_width > 0),
  palette jsonb not null default '[]'::jsonb check (jsonb_typeof(palette) = 'array'),
  regions jsonb not null default '[]'::jsonb check (jsonb_typeof(regions) = 'array'),
  sort_order integer not null default 0,
  is_published boolean not null default false,
  check (not is_published or (jsonb_array_length(palette) > 0 and jsonb_array_length(regions) > 0))
);
create index if not exists event_drawings_event_order on public.event_drawings(event_id, sort_order, id);

alter table public.coloring_events enable row level security;
alter table public.event_drawings enable row level security;
revoke all on public.coloring_events, public.event_drawings from public, anon, authenticated;
grant select on public.coloring_events, public.event_drawings to anon, authenticated;
grant all on public.coloring_events, public.event_drawings to service_role;

drop policy if exists "Read active coloring events" on public.coloring_events;
create policy "Read active coloring events" on public.coloring_events
  for select to anon, authenticated using (
    is_published and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now())
  );
drop policy if exists "Read published event drawings" on public.event_drawings;
create policy "Read published event drawings" on public.event_drawings
  for select to anon, authenticated using (
    is_published and exists (select 1 from public.coloring_events e where e.id = event_id)
  );

insert into public.coloring_events(id, title, description, banner_url, button_text, is_published)
values ('christmas', 'Christmas Magic', 'Bring a little Christmas magic to life, one color at a time.',
'https://staticassets.chromastudio.ai/sites/chromastudio/public/photo_2026-12-07_17-59-41-8cd48668.png',
'Explore Christmas', true)
on conflict (id) do nothing;

-- Drafts are ready for artwork data; they stay hidden until published.
insert into public.event_drawings(id, event_id, title, sort_order) values
('event-christmas-tree', 'christmas', 'Christmas Tree', 1),
('event-christmas-santa', 'christmas', 'Santa’s Workshop', 2),
('event-christmas-snowman', 'christmas', 'Snowy Christmas', 3),
('event-christmas-gifts', 'christmas', 'Christmas Gifts', 4),
('event-christmas-reindeer', 'christmas', 'Festive Reindeer', 5),
('event-christmas-village', 'christmas', 'Christmas Village', 6)
on conflict (id) do nothing;

notify pgrst, 'reload schema';
commit;
