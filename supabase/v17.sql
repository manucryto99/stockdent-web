-- StockDent v1.7 : suggestions de cabinets (recherche tolérante aux fautes)
create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;

-- Renvoie au plus 5 noms de cabinets proches de la saisie (3 caractères minimum)
create or replace function public.search_clinics(p_query text)
returns json language plpgsql stable security definer set search_path = '' as $$
declare q text := lower(extensions.unaccent(btrim(coalesce(p_query, ''))));
begin
  if auth.uid() is null or length(q) < 3 then return '[]'::json; end if;
  return coalesce((select json_agg(x.name) from (
    select c.name, extensions.similarity(lower(extensions.unaccent(c.name)), q) as s
    from public.clinics c
    where lower(extensions.unaccent(c.name)) like '%' || q || '%'
       or extensions.similarity(lower(extensions.unaccent(c.name)), q) > 0.25
       or extensions.word_similarity(q, lower(extensions.unaccent(c.name))) > 0.5
    order by s desc limit 5) x), '[]'::json);
end $$;
revoke execute on function public.search_clinics(text) from public, anon;
grant execute on function public.search_clinics(text) to authenticated;
