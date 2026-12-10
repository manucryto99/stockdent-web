-- StockDent v2.16 : prix d'achat unitaire pour la valorisation du stock
alter table public.products add column if not exists unit_price numeric(10,2) check (unit_price is null or unit_price >= 0);
