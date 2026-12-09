-- Remove the sample story and its chapter links. Catalog artwork is retained.
begin;
delete from public.drawing_stories where id = 'woodland-adventure';
commit;
