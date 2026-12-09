begin;

-- Painted story pages: an optional painted picture per drawing. When set, a coloured area shows that part of the
-- painting (soft light and shade, like the story banner) instead of one flat colour. Older app versions ignore it.
alter table public.catalog_drawings add column if not exists painted_path text
  check (painted_path is null or painted_path ~ '^[A-Za-z0-9/_.-]+$');

create or replace function public.get_catalog_drawing(p_id text)
 returns jsonb
 language sql
 stable
 set search_path to ''
as $function$
  select jsonb_build_object(
    'id', d.id, 'title', d.title, 'category_id', d.category_id, 'category_label', c.label, 'outline_path', d.outline_path,
    'painted_path', d.painted_path,
    'size', d.size, 'line_width', d.line_width, 'palette', d.palette, 'gradients', d.gradients, 'regions', d.regions,
    'added_at', d.added_at, 'completed_count', d.completed_count,
    'extra_category_ids', coalesce((select jsonb_agg(l.category_id order by l.category_id)
                                    from public.catalog_drawing_categories l where l.drawing_id = d.id), '[]'::jsonb))
  from public.catalog_drawings d join public.catalog_categories c on c.id = d.category_id
  where d.id = p_id and d.is_published and c.is_published;
$function$;

notify pgrst, 'reload schema';
commit;
