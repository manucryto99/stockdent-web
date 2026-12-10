-- StockDent v2.19 — prix indicatifs trouvés en ligne (fonction price-web)
-- Cache partagé des prix publics (aucune donnée de cabinet). RLS activée sans politique :
-- seule la fonction price-web (clé service) y lit et écrit.
create table if not exists public.web_prices (
  code text primary key,
  price numeric,
  offers jsonb not null default '[]'::jsonb,
  query text,
  checked_at timestamptz not null default now()
);
alter table public.web_prices enable row level security;

-- Les prix « référence » et « web » ne sont pas des prix d'achat réels : ils n'alimentent pas le prix de référence.
create or replace function public.contribute_shared_price()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  if new.code is null or new.clinic_id is null or new.unit_price is null or new.unit_price <= 0 then return new; end if;
  if not public.is_standard_code(new.code) then return new; end if;
  if tg_table_name = 'products' and coalesce(new.price_source, 'manuel') in ('reference', 'web') then return new; end if;
  if exists (select 1 from public.clinics where id = new.clinic_id and demo) then return new; end if;
  insert into public.shared_prices (code, clinic_id, price, updated_at) values (new.code, new.clinic_id, new.unit_price, now())
    on conflict (code, clinic_id) do update set price = excluded.price, updated_at = now();
  return new;
end $function$;
