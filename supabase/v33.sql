-- StockDent v2.27 — fournisseurs du cabinet (site web de commande, recherche, e-mail) et produits « en commande »
create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id),
  name text not null,
  url text,
  search_url text,          -- modèle facultatif, {q} = référence ou nom du produit
  email text,
  updated_at timestamptz not null default now()
);
create unique index if not exists suppliers_clinic_name on public.suppliers (clinic_id, lower(name));
alter table public.suppliers enable row level security;
create policy "clinic read suppliers" on public.suppliers for select using (clinic_id = (select current_clinic()));
create policy "clinic insert suppliers" on public.suppliers for insert with check (clinic_id = (select current_clinic()) and (select current_clinic_writable()));
create policy "clinic update suppliers" on public.suppliers for update using (clinic_id = (select current_clinic()) and (select current_clinic_writable())) with check (clinic_id = (select current_clinic()));

alter table public.products add column if not exists ordered_at timestamptz;
alter table public.products add column if not exists ordered_qty integer;
alter table public.products add column if not exists reference text;

-- Référence fabricant connue (catalogue du cabinet, sinon base officielle), pour chercher le produit sur le site du fournisseur
create or replace function public.products_fill_manufacturer()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if new.code is not null then
    if new.manufacturer is null then new.manufacturer := public.known_manufacturer(new.clinic_id, new.code); end if;
    if new.reference is null then
      new.reference := coalesce(
        (select nullif(trim(c.reference), '') from public.catalog c where c.clinic_id = new.clinic_id and c.code = new.code limit 1),
        (select nullif(trim(o.reference), '') from public.official_names o where o.code = new.code and o.found limit 1));
    end if;
  end if;
  return new;
end $$;
create or replace function public.official_fill_manufacturer()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if new.found then
    update public.products set manufacturer = coalesce(manufacturer, nullif(trim(new.manufacturer), '')), reference = coalesce(reference, nullif(trim(new.reference), ''))
      where code = new.code and (manufacturer is null or reference is null);
  end if;
  return new;
end $$;
update public.products set reference = null where reference is null and code is not null;   -- déclenche le remplissage
