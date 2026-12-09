-- StockDent v2.3 + v2.4 (appliqué le 09/12/2026 en une seule migration, saisies masquées au lieu d'être supprimées)
-- NB : shared_name() et contribute_shared_name() filtrent aussi hidden (voir migration stockdent_v24_official_names_growth)
-- StockDent v2.3 : priorité aux noms officiels (EUDAMED / FDA) sur les noms saisis par les cabinets
-- Ordre de recherche : catalogue du cabinet > nom officiel (en cache) > bases officielles > base commune

create table if not exists public.official_names (
  code         text primary key,
  found        boolean not null,
  name         text,
  manufacturer text,
  reference    text,
  source       text not null,
  checked_at   timestamptz not null default now()
);
alter table public.official_names enable row level security;
alter table public.shared_names add column if not exists hidden boolean not null default false;

create or replace function public.find_product_name(p_code text) returns json
language plpgsql stable security definer set search_path = '' as $$
declare v_clinic uuid := public.current_clinic(); r public.catalog%rowtype; o public.official_names%rowtype; s json; need boolean;
begin
  if auth.uid() is null or coalesce(p_code, '') = '' then return null; end if;
  select * into r from public.catalog where clinic_id = v_clinic and code = p_code;
  if r.code is not null then
    return json_build_object('name', r.name, 'manufacturer', r.manufacturer, 'reference', r.reference, 'category', r.category,
                             'source', coalesce(r.source, 'catalogue'), 'scope', 'clinic');
  end if;
  select * into o from public.official_names where code = p_code;
  if o.code is not null and o.found then
    return json_build_object('name', o.name, 'manufacturer', o.manufacturer, 'reference', o.reference,
                             'source', o.source, 'scope', 'official');
  end if;
  -- Absent des bases officielles : on ne réinterroge qu'au bout de 7 jours
  need := o.code is null or o.checked_at < now() - interval '7 days';
  s := case when public.is_standard_code(p_code) then public.shared_name(p_code) end;
  return coalesce(s::jsonb || '{"scope":"shared"}'::jsonb, '{}'::jsonb) || jsonb_build_object('need_official', need);
end $$;

-- Outils d'administration : voir et corriger le nom d'un code dans la base commune
create or replace function public.admin_name_info(p_code text) returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.platform_admins where user_id = auth.uid()) then return json_build_object('error', 'Réservé à l''administrateur'); end if;
  return json_build_object(
    'official', (select row_to_json(o) from public.official_names o where code = p_code),
    'contributions', coalesce((select json_agg(x order by x.n desc) from (
        select min(name) as name, count(*) as n from public.shared_names where code = p_code and not hidden group by lower(btrim(name))) x), '[]'::json));
end $$;

create or replace function public.admin_set_name(p_code text, p_name text) returns json
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.platform_admins where user_id = auth.uid()) then return json_build_object('error', 'Réservé à l''administrateur'); end if;
  if length(btrim(coalesce(p_name, ''))) < 3 then return json_build_object('error', 'Nom trop court'); end if;
  insert into public.official_names (code, found, name, source, checked_at)
    values (p_code, true, left(btrim(p_name), 120), 'StockDent (validé)', now())
    on conflict (code) do update set found = true, name = excluded.name, manufacturer = null, reference = null,
      source = excluded.source, checked_at = now();
  return json_build_object('ok', true);
end $$;

create or replace function public.admin_clear_contributions(p_code text) returns json
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not exists (select 1 from public.platform_admins where user_id = auth.uid()) then return json_build_object('error', 'Réservé à l''administrateur'); end if;
  update public.shared_names set hidden = true where code = p_code and not hidden;  -- masquage (pas de suppression)
  get diagnostics n = row_count;
  return json_build_object('ok', true, 'removed', n);
end $$;

revoke execute on function public.admin_name_info(text), public.admin_set_name(text, text), public.admin_clear_contributions(text) from public, anon;
grant execute on function public.admin_name_info(text), public.admin_set_name(text, text), public.admin_clear_contributions(text) to authenticated;

-- Statistiques : ajout des noms officiels en cache
create or replace function public.shared_stats() returns json
language sql stable security definer set search_path = '' as $$
  select case when exists (select 1 from public.platform_admins where user_id = auth.uid())
    then json_build_object('codes', (select count(distinct code) from public.shared_names),
                           'contributions', (select count(*) from public.shared_names),
                           'official', (select count(*) from public.official_names where found))
    else null end
$$;

-- StockDent v2.4 : courbe des créations (admin) et taille de la base commune (tous les utilisateurs)

-- Nombre de produits connus de la base commune (noms des cabinets + noms officiels trouvés)
create or replace function public.shared_count() returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::int from (
    select code from public.shared_names where not hidden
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
