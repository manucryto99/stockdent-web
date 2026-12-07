-- StockDent v1.4 : statistiques réservées à l'administrateur de la plateforme
create table if not exists public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.platform_admins enable row level security;
revoke all on public.platform_admins from anon, authenticated;

create or replace function public.is_platform_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_admins where user_id = auth.uid())
$$;

create or replace function public.admin_stats()
returns json language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.platform_admins where user_id = auth.uid()) then
    return json_build_object('error', 'Accès réservé');
  end if;
  return json_build_object(
    'users',            (select count(*) from auth.users),
    'users_with_clinic',(select count(*) from public.clinic_members),
    'users_7d',         (select count(*) from auth.users where created_at > now() - interval '7 days'),
    'users_30d',        (select count(*) from auth.users where created_at > now() - interval '30 days'),
    'clinics',          (select count(*) from public.clinics),
    'clinics_30d',      (select count(*) from public.clinics where created_at > now() - interval '30 days'),
    'active_clinics_30d',(select count(distinct clinic_id) from public.movements where at > now() - interval '30 days'),
    'clinic_list', coalesce((select json_agg(x order by x.created_at desc) from (
        select c.name, c.created_at,
          (select count(*) from public.clinic_members m where m.clinic_id = c.id) as members,
          (select count(*) from public.products p where p.clinic_id = c.id) as products,
          (select count(*) from public.movements v where v.clinic_id = c.id and v.at > now() - interval '30 days') as moves_30d,
          (select max(v.at) from public.movements v where v.clinic_id = c.id) as last_activity
        from public.clinics c) x), '[]'::json),
    'user_list', coalesce((select json_agg(y order by y.created_at desc) from (
        select u.email, u.created_at, u.last_sign_in_at, c.name as clinic, m.role
        from auth.users u
        left join public.clinic_members m on m.user_id = u.id
        left join public.clinics c on c.id = m.clinic_id) y), '[]'::json)
  );
end $$;

revoke execute on function public.is_platform_admin(), public.admin_stats() from public, anon;
grant execute on function public.is_platform_admin(), public.admin_stats() to authenticated;

-- Administrateur de la plateforme
insert into public.platform_admins (user_id)
  select id from auth.users where lower(email) = 'manu1999@gmail.com'
  on conflict do nothing;
