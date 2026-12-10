-- StockDent v2.18 : récupération automatique des prix
-- 1) prix des catalogues fournisseurs importés ; 2) prix de référence communautaire (médiane, au moins 3 cabinets)

alter table public.catalog  add column if not exists unit_price numeric(10,2) check (unit_price is null or unit_price >= 0);
alter table public.products add column if not exists price_source text;   -- 'manuel' | 'catalogue' | 'reference'
alter table public.clinics  add column if not exists demo boolean not null default false;
update public.clinics set demo = true where name = 'Cabinet Démo StockDent';

create table if not exists public.shared_prices (
  code       text not null,
  clinic_id  uuid not null,
  price      numeric(10,2) not null check (price > 0),
  updated_at timestamptz not null default now(),
  primary key (code, clinic_id)
);
create index if not exists shared_prices_code_idx on public.shared_prices(code);
alter table public.shared_prices enable row level security;

-- Contribution anonyme : seuls les prix saisis à la main ou issus d'un catalogue, hors cabinet de démonstration
create or replace function public.contribute_shared_price() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.code is null or new.clinic_id is null or new.unit_price is null or new.unit_price <= 0 then return new; end if;
  if not public.is_standard_code(new.code) then return new; end if;
  if tg_table_name = 'products' and coalesce(new.price_source, 'manuel') = 'reference' then return new; end if;
  if exists (select 1 from public.clinics where id = new.clinic_id and demo) then return new; end if;
  insert into public.shared_prices (code, clinic_id, price, updated_at) values (new.code, new.clinic_id, new.unit_price, now())
    on conflict (code, clinic_id) do update set price = excluded.price, updated_at = now();
  return new;
end $$;

create or replace trigger products_share_price after insert or update of unit_price, code on public.products
  for each row execute function public.contribute_shared_price();
create or replace trigger catalog_share_price after insert or update of unit_price on public.catalog
  for each row execute function public.contribute_shared_price();

-- Prix connus pour une liste de codes : catalogue du cabinet d'abord, sinon médiane d'au moins 3 cabinets
create or replace function public.ref_prices(p_codes text[]) returns json
language sql stable security definer set search_path = '' as $$
  with c as (select unnest(p_codes) as code),
  own as (select k.code, k.unit_price from public.catalog k join c using (code)
          where k.clinic_id = public.current_clinic() and k.unit_price is not null),
  com as (select s.code, round((percentile_cont(0.5) within group (order by s.price))::numeric, 2) as price, count(*) as n
          from public.shared_prices s join c using (code)
          where s.clinic_id <> coalesce(public.current_clinic(), '00000000-0000-0000-0000-000000000000'::uuid)
          group by s.code having count(*) >= 3)
  select case when auth.uid() is null then '[]'::json else coalesce(json_agg(x), '[]'::json) end from (
    select code, unit_price as price, 'catalogue' as source, null::bigint as clinics from own
    union all
    select com.code, com.price, 'reference', com.n from com where com.code not in (select code from own)) x
$$;

grant execute on function public.ref_prices(text[]) to authenticated;

insert into public.shared_prices (code, clinic_id, price)
  select p.code, p.clinic_id, p.unit_price from public.products p join public.clinics k on k.id = p.clinic_id
  where not k.demo and p.unit_price > 0 and public.is_standard_code(p.code)
  on conflict do nothing;
