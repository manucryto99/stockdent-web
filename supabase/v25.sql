-- StockDent v2.11 : historique quotidien des alertes par cabinet
create table if not exists public.alert_history (
  clinic_id     uuid not null,  -- sans clé étrangère : un cabinet supprimé laisse juste un historique orphelin
  day           date not null,
  expired_lots  int not null default 0,
  expired_units int not null default 0,
  soon_lots     int not null default 0,
  soon_units    int not null default 0,
  low_products  int not null default 0,
  out_products  int not null default 0,
  products      int not null default 0,
  units         int not null default 0,
  updated_at    timestamptz not null default now(),
  primary key (clinic_id, day)
);
alter table public.alert_history enable row level security;
create policy alert_history_read on public.alert_history for select to authenticated using (clinic_id = public.current_clinic());

-- Photo des alertes d'un cabinet (péremption proche = 30 jours, comme dans l'appli par défaut)
create or replace function public.record_alert_history(p_clinic uuid default null) returns int
language plpgsql security definer set search_path = '' as $$
declare v_day date := (now() at time zone 'Europe/Paris')::date; n int;
begin
  with c as (select id from public.clinics where p_clinic is null or id = p_clinic),
  tot as (select p.clinic_id, p.id, coalesce(p.min_qty, 1) as min_qty, coalesce(sum(l.qty) filter (where l.qty > 0), 0) as total
          from public.products p left join public.lots l on l.product_id = p.id
          where p.clinic_id in (select id from c) group by p.clinic_id, p.id, p.min_qty),
  lt as (select l.clinic_id,
            count(*) filter (where l.expiry < v_day) as expired_lots, coalesce(sum(l.qty) filter (where l.expiry < v_day), 0) as expired_units,
            count(*) filter (where l.expiry >= v_day and l.expiry <= v_day + 30) as soon_lots,
            coalesce(sum(l.qty) filter (where l.expiry >= v_day and l.expiry <= v_day + 30), 0) as soon_units
          from public.lots l where l.qty > 0 and l.expiry is not null and l.clinic_id in (select id from c) group by l.clinic_id),
  pr as (select clinic_id, count(*) filter (where min_qty > 0 and total <= min_qty) as low_products,
            count(*) filter (where total = 0) as out_products, count(*) as products, coalesce(sum(total), 0) as units
          from tot group by clinic_id)
  insert into public.alert_history (clinic_id, day, expired_lots, expired_units, soon_lots, soon_units, low_products, out_products, products, units, updated_at)
  select c.id, v_day, coalesce(lt.expired_lots, 0), coalesce(lt.expired_units, 0), coalesce(lt.soon_lots, 0), coalesce(lt.soon_units, 0),
         coalesce(pr.low_products, 0), coalesce(pr.out_products, 0), coalesce(pr.products, 0), coalesce(pr.units, 0), now()
  from c left join lt on lt.clinic_id = c.id left join pr on pr.clinic_id = c.id
  on conflict (clinic_id, day) do update set expired_lots = excluded.expired_lots, expired_units = excluded.expired_units,
    soon_lots = excluded.soon_lots, soon_units = excluded.soon_units, low_products = excluded.low_products,
    out_products = excluded.out_products, products = excluded.products, units = excluded.units, updated_at = now();
  get diagnostics n = row_count;
  return n;
end $$;

-- Appelé par l'appli à l'ouverture et après chaque mouvement : met à jour le point du jour de son cabinet
create or replace function public.record_my_alerts() returns int
language plpgsql security definer set search_path = '' as $$
declare v uuid := public.current_clinic();
begin
  if auth.uid() is null or v is null then return 0; end if;
  return public.record_alert_history(v);
end $$;

-- Historique des N derniers jours du cabinet
create or replace function public.my_alert_history(p_days int default 30) returns json
language sql stable security definer set search_path = '' as $$
  select coalesce(json_agg(json_build_object('d', day, 'expired', expired_lots, 'soon', soon_lots, 'low', low_products, 'out', out_products,
                                             'expired_units', expired_units, 'soon_units', soon_units, 'units', units) order by day), '[]'::json)
  from public.alert_history
  where clinic_id = public.current_clinic() and auth.uid() is not null
    and day > (now() at time zone 'Europe/Paris')::date - least(greatest(coalesce(p_days, 30), 7), 365)
$$;

revoke execute on function public.record_alert_history(uuid) from public, anon, authenticated;
grant execute on function public.record_my_alerts(), public.my_alert_history(int) to authenticated;

-- Photo quotidienne de tous les cabinets à 23 h 50 (heure de Paris en hiver ; 22 h 50 en été)
create extension if not exists pg_cron;
select cron.schedule('stockdent-alert-history', '50 21 * * *', 'select public.record_alert_history()');
select public.record_alert_history();
