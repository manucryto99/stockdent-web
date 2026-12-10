-- StockDent v2.20 — compteur des requêtes envoyées aux services de recherche de prix (Serper, Tavily)
-- RLS activée sans politique : seule la fonction price-web (clé service) lit et écrit.
create table if not exists public.api_usage (
  day date not null default current_date,
  provider text not null,
  n integer not null default 0,
  primary key (day, provider)
);
alter table public.api_usage enable row level security;
-- Requêtes déjà consommées pendant les tests du 10/12/2026, avant la mise en place du compteur (estimation)
insert into public.api_usage (day, provider, n) values ('2026-12-10', 'serper', 46), ('2026-12-10', 'tavily', 30)
  on conflict (day, provider) do nothing;
