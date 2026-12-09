begin;

-- Check all story assignments, including drafts, without exposing chapter content.
create function public.is_story_drawing(p_drawing_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.drawing_story_pages p where p.drawing_id = p_drawing_id
  );
$$;
revoke all on function public.is_story_drawing(text) from public;
grant execute on function public.is_story_drawing(text) to anon, authenticated, service_role;

-- Keep the existing catalog relationships, filters, counts, and pagination.
-- Invoker security preserves the catalog's row-level access rules.
create view public.canvas_drawings with (security_invoker = true) as
select d.* from public.catalog_drawings d
where not public.is_story_drawing(d.id);
revoke all on public.canvas_drawings from public;
grant select on public.canvas_drawings to anon, authenticated, service_role;

notify pgrst, 'reload schema';
commit;
