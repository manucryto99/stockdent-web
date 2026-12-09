-- StockDent v2.2 : base commune des noms de produits, alimentée par tous les cabinets
-- Seuls le code standard (GTIN-14 ou HIBC) et le nom du produit sont partagés :
-- jamais les quantités, les lots, ni l'identité du cabinet (qui n'est pas lisible par les autres).

create table if not exists public.shared_names (
  code       text not null,
  clinic_id  uuid not null references public.clinics(id) on delete cascade,
  name       text not null,
  updated_at timestamptz not null default now(),
  primary key (code, clinic_id)
);
create index if not exists shared_names_code_idx on public.shared_names(code);
alter table public.shared_names enable row level security;
revoke all on public.shared_names from anon, authenticated;   -- accès uniquement par les fonctions ci-dessous

-- Seuls les codes standards sont partagés (un code interne d'un cabinet n'a pas de sens ailleurs)
create or replace function public.is_standard_code(p text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(p ~ '^\d{14}$' or p ~ '^\+[A-Z][A-Z0-9]{3}[A-Z0-9]{2,}$', false)
$$;

-- Contribution automatique à chaque nom de produit enregistré (stock ou catalogue du cabinet)
create or replace function public.contribute_shared_name() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.code is null or new.clinic_id is null or not public.is_standard_code(new.code) then return new; end if;
  if length(btrim(coalesce(new.name, ''))) < 3 then return new; end if;
  insert into public.shared_names (code, clinic_id, name, updated_at)
    values (new.code, new.clinic_id, left(btrim(new.name), 120), now())
    on conflict (code, clinic_id) do update set name = excluded.name, updated_at = now();
  return new;
end $$;

drop trigger if exists products_share_name on public.products;
create trigger products_share_name after insert or update of name, code on public.products
  for each row execute function public.contribute_shared_name();
drop trigger if exists catalog_share_name on public.catalog;
create trigger catalog_share_name after insert or update of name on public.catalog
  for each row execute function public.contribute_shared_name();

-- Nom le plus fréquent pour un code (à égalité : le plus récent)
create or replace function public.shared_name(p_code text) returns json
language sql stable security definer set search_path = '' as $$
  select json_build_object('name', x.name, 'clinics', x.n, 'source', 'Base commune StockDent')
  from (select min(name) as name, count(*) as n, max(updated_at) as last
        from public.shared_names where code = p_code
        group by lower(btrim(name)) order by count(*) desc, max(updated_at) desc limit 1) x
$$;

-- Recherche du nom à la demande : catalogue du cabinet d'abord, puis base commune
create or replace function public.find_product_name(p_code text) returns json
language plpgsql stable security definer set search_path = '' as $$
declare v_clinic uuid := public.current_clinic(); r public.catalog%rowtype; s json;
begin
  if auth.uid() is null or coalesce(p_code, '') = '' then return null; end if;
  select * into r from public.catalog where clinic_id = v_clinic and code = p_code;
  if r.code is not null then
    return json_build_object('name', r.name, 'manufacturer', r.manufacturer, 'reference', r.reference, 'category', r.category,
                             'source', coalesce(r.source, 'catalogue'), 'scope', 'clinic');
  end if;
  if public.is_standard_code(p_code) then
    s := public.shared_name(p_code);
    if s is not null then return (s::jsonb || '{"scope":"shared"}'::jsonb)::json; end if;
  end if;
  return null;
end $$;

-- Nombre de références du catalogue du cabinet (sans tout charger)
create or replace function public.catalog_count() returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.catalog where clinic_id = public.current_clinic()
$$;

-- Taille de la base commune (tableau d'administration)
create or replace function public.shared_stats() returns json
language sql stable security definer set search_path = '' as $$
  select case when exists (select 1 from public.platform_admins where user_id = auth.uid())
    then json_build_object('codes', (select count(distinct code) from public.shared_names),
                           'contributions', (select count(*) from public.shared_names))
    else null end
$$;

revoke execute on function public.shared_name(text), public.find_product_name(text), public.catalog_count(), public.shared_stats(),
  public.contribute_shared_name(), public.is_standard_code(text) from public, anon;
grant execute on function public.find_product_name(text), public.catalog_count(), public.shared_stats() to authenticated;

-- Reprise de l'existant
insert into public.shared_names (code, clinic_id, name)
  select code, clinic_id, left(btrim(name), 120) from public.products
  where clinic_id is not null and public.is_standard_code(code) and length(btrim(name)) >= 3
  on conflict do nothing;
insert into public.shared_names (code, clinic_id, name)
  select code, clinic_id, left(btrim(name), 120) from public.catalog
  where public.is_standard_code(code) and length(btrim(name)) >= 3
  on conflict do nothing;
