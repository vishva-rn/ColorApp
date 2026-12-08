alter table public.catalog_drawings add column if not exists mystery_date date;

create unique index if not exists catalog_drawings_published_mystery_date_idx
  on public.catalog_drawings (mystery_date)
  where mystery_date is not null and is_published;

notify pgrst, 'reload schema';
