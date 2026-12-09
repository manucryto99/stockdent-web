-- StockDent v2.4 : courbe des créations (admin) et taille de la base commune (tous les utilisateurs)

-- Nombre de produits connus de la base commune (noms des cabinets + noms officiels trouvés)
create or replace function public.shared_count() returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::int from (
    select code from public.shared_names
    union
    select code from public.official_names where found) x
$$;

-- Créations de comptes et de cabinets par jour, semaine ou mois (12 dernières périodes)
create or replace function public.admin_growth(p_unit text default 'week') returns json
language plpgsql stable security definer set search_path = '' as $$
declare u text := case when p_unit in ('day', 'month') then p_unit else 'week' end;
begin
  if not exists (select 1 from public.platform_admins where user_id = auth.uid()) then return json_build_object('error', 'Réservé à l''administrateur'); end if;
  return (select json_agg(json_build_object('p', p::date, 'users', nu, 'clinics', nc) order by p) from (
    select g.p,
      (select count(*) from auth.users a where a.created_at >= g.p and a.created_at < g.p + ('1 ' || u)::interval) nu,
      (select count(*) from public.clinics c where c.created_at >= g.p and c.created_at < g.p + ('1 ' || u)::interval) nc
    from generate_series(date_trunc(u, now()) - ('11 ' || u)::interval, date_trunc(u, now()), ('1 ' || u)::interval) g(p)) t);
end $$;

-- Statistiques admin : total de la base commune
create or replace function public.shared_stats() returns json
language sql stable security definer set search_path = '' as $$
  select case when exists (select 1 from public.platform_admins where user_id = auth.uid())
    then json_build_object('total', public.shared_count(),
                           'codes', (select count(distinct code) from public.shared_names),
                           'contributions', (select count(*) from public.shared_names),
                           'official', (select count(*) from public.official_names where found))
    else null end
$$;

revoke execute on function public.shared_count(), public.admin_growth(text) from public, anon;
grant execute on function public.shared_count(), public.admin_growth(text) to authenticated;
