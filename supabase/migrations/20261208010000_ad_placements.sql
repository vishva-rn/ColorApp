begin;

create table if not exists public.ad_placements (
  platform text not null check (platform in ('ios', 'android')),
  placement text not null,
  enabled boolean not null default false,
  primary key (platform, placement)
);

alter table public.ad_placements enable row level security;
revoke all on public.ad_placements from public, anon, authenticated;
grant select on public.ad_placements to anon, authenticated;
grant all on public.ad_placements to service_role;
create policy "Read ad placements" on public.ad_placements
  for select to anon, authenticated using (true);

insert into public.ad_placements (platform, placement, enabled)
values ('android', 'new_drawing_reward', true), ('ios', 'new_drawing_reward', true)
on conflict (platform, placement) do nothing;

commit;
