-- StockDent v2.22 — fabricant des produits (pour attribuer les fournisseurs en masse « par fabricant »)
alter table public.products add column if not exists manufacturer text;

-- Fabricant connu pour un code : catalogue du cabinet, sinon base officielle (EUDAMED / GUDID)
create or replace function public.known_manufacturer(p_clinic uuid, p_code text)
returns text language sql stable security definer set search_path to '' as $$
  select coalesce(
    (select nullif(trim(c.manufacturer), '') from public.catalog c where c.clinic_id = p_clinic and c.code = p_code limit 1),
    (select nullif(trim(o.manufacturer), '') from public.official_names o where o.code = p_code and o.found limit 1));
$$;
revoke all on function public.known_manufacturer(uuid, text) from public, anon, authenticated;

create or replace function public.products_fill_manufacturer()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if new.manufacturer is null and new.code is not null then new.manufacturer := public.known_manufacturer(new.clinic_id, new.code); end if;
  return new;
end $$;
create or replace trigger products_fill_manufacturer before insert or update on public.products
  for each row execute function public.products_fill_manufacturer();

-- Quand un nom officiel arrive plus tard, on complète les produits déjà créés
create or replace function public.official_fill_manufacturer()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if new.found and nullif(trim(new.manufacturer), '') is not null then
    update public.products set manufacturer = trim(new.manufacturer) where code = new.code and manufacturer is null;
  end if;
  return new;
end $$;
create or replace trigger official_fill_manufacturer after insert or update on public.official_names
  for each row execute function public.official_fill_manufacturer();

update public.products p set manufacturer = public.known_manufacturer(p.clinic_id, p.code) where p.manufacturer is null and p.code is not null;
