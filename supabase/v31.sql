-- StockDent v2.21 — fournisseur par produit (liste de commande par fournisseur)
alter table public.products add column if not exists supplier text;
alter table public.catalog add column if not exists supplier text;
