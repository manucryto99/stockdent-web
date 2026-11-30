-- StockDent : tables Supabase (à coller dans SQL Editor > New query > Run)

create table if not exists public.products (
  id          uuid primary key,
  code        text unique,              -- GTIN (GS1) ou code HIBC primaire ; null si saisi à la main
  name        text not null,
  category    text,
  min_qty     integer not null default 1,  -- alerte quand le stock total est <= ce seuil
  created_at  timestamptz not null default now()
);

create table if not exists public.lots (
  id          uuid primary key,
  product_id  uuid not null references public.products(id) on delete cascade,
  lot         text,
  expiry      date,
  qty         integer not null check (qty >= 0),
  updated_at  timestamptz not null default now()
);
create index if not exists lots_product_idx on public.lots(product_id);

create table if not exists public.movements (
  id           uuid primary key,
  at           timestamptz not null default now(),
  type         text not null check (type in ('in','out')),
  product_id   uuid,                      -- conservé même si le produit est supprimé
  product_name text not null,
  lot          text,
  expiry       date,
  qty          integer not null,
  user_name    text,
  note         text
);
create index if not exists movements_at_idx on public.movements(at desc);

-- Sécurité : seuls les utilisateurs connectés (comptes du cabinet) lisent et écrivent.
alter table public.products  enable row level security;
alter table public.lots      enable row level security;
alter table public.movements enable row level security;

drop policy if exists "cabinet products"  on public.products;
drop policy if exists "cabinet lots"      on public.lots;
drop policy if exists "cabinet movements" on public.movements;
create policy "cabinet products"  on public.products  for all to authenticated using (true) with check (true);
create policy "cabinet lots"      on public.lots      for all to authenticated using (true) with check (true);
create policy "cabinet movements" on public.movements for all to authenticated using (true) with check (true);
