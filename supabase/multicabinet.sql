-- StockDent v1.2 : plusieurs cabinets, chaque utilisateur ne voit que le sien.
-- À exécuter après schema.sql (remplace catalog.sql).
create extension if not exists pgcrypto with schema extensions;

-- Cabinets et membres
create table if not exists public.clinics (
  id             uuid primary key default gen_random_uuid(),
  name           text not null,
  join_code_hash text not null,                 -- code à 6 chiffres, stocké chiffré
  created_by     uuid references auth.users(id) on delete set null,
  created_at     timestamptz not null default now()
);
create unique index if not exists clinics_name_uidx on public.clinics (lower(btrim(name)));

create table if not exists public.clinic_members (
  user_id      uuid primary key references auth.users(id) on delete cascade,   -- un seul cabinet par utilisateur
  clinic_id    uuid not null references public.clinics(id) on delete cascade,
  role         text not null default 'member' check (role in ('admin','member')),
  display_name text,
  joined_at    timestamptz not null default now()
);
create index if not exists clinic_members_clinic_idx on public.clinic_members(clinic_id);

create table if not exists public.clinic_join_attempts (
  id bigserial primary key, user_id uuid not null, clinic_id uuid, at timestamptz not null default now(), success boolean not null
);
alter table public.clinic_join_attempts add column if not exists clinic_id uuid;
create index if not exists join_attempts_user_idx on public.clinic_join_attempts(user_id, at);
create index if not exists join_attempts_clinic_idx on public.clinic_join_attempts(clinic_id, at);

create or replace function public.current_clinic() returns uuid
language sql stable security definer set search_path = '' as $$
  select clinic_id from public.clinic_members where user_id = auth.uid()
$$;

-- Rattachement des données au cabinet
alter table public.products  add column if not exists clinic_id uuid references public.clinics(id) on delete cascade default public.current_clinic();
alter table public.lots      add column if not exists clinic_id uuid references public.clinics(id) on delete cascade default public.current_clinic();
alter table public.movements add column if not exists clinic_id uuid references public.clinics(id) on delete cascade default public.current_clinic();
create index if not exists products_clinic_idx  on public.products(clinic_id);
create index if not exists lots_clinic_idx      on public.lots(clinic_id);
create index if not exists movements_clinic_idx on public.movements(clinic_id, at desc);
alter table public.products drop constraint if exists products_code_key;
create unique index if not exists products_clinic_code_uidx on public.products(clinic_id, code);

create table if not exists public.catalog (
  clinic_id    uuid not null default public.current_clinic() references public.clinics(id) on delete cascade,
  code         text not null,
  name         text not null,
  manufacturer text,
  reference    text,
  category     text,
  source       text,
  updated_at   timestamptz not null default now(),
  primary key (clinic_id, code)
);

-- Sécurité : chaque utilisateur n'accède qu'aux lignes de son cabinet
alter table public.clinics              enable row level security;
alter table public.clinic_members       enable row level security;
alter table public.clinic_join_attempts enable row level security;
alter table public.catalog              enable row level security;

drop policy if exists "cabinet products"  on public.products;
drop policy if exists "cabinet lots"      on public.lots;
drop policy if exists "cabinet movements" on public.movements;
drop policy if exists "clinic products"   on public.products;
drop policy if exists "clinic lots"       on public.lots;
drop policy if exists "clinic movements"  on public.movements;
drop policy if exists "clinic catalog"    on public.catalog;
drop policy if exists "clinic members read" on public.clinic_members;
create policy "clinic products"  on public.products  for all to authenticated using (clinic_id = (select public.current_clinic())) with check (clinic_id = (select public.current_clinic()));
create policy "clinic lots"      on public.lots      for all to authenticated using (clinic_id = (select public.current_clinic())) with check (clinic_id = (select public.current_clinic()));
create policy "clinic movements" on public.movements for all to authenticated using (clinic_id = (select public.current_clinic())) with check (clinic_id = (select public.current_clinic()));
create policy "clinic catalog"   on public.catalog   for all to authenticated using (clinic_id = (select public.current_clinic())) with check (clinic_id = (select public.current_clinic()));
create policy "clinic members read" on public.clinic_members for select to authenticated using (clinic_id = (select public.current_clinic()));

revoke all on public.clinics, public.clinic_join_attempts from anon, authenticated;
revoke all on public.clinic_members, public.catalog from anon;
grant select on public.clinic_members to authenticated;
grant select, insert, update, delete on public.catalog to authenticated;

-- Créer un cabinet (le créateur en devient administrateur)
create or replace function public.create_clinic(p_name text, p_code text, p_display_name text default null)
returns json language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_id uuid; v_first boolean; v_name text := btrim(coalesce(p_name, ''));
begin
  if v_uid is null then return json_build_object('error', 'Non connecté'); end if;
  if exists (select 1 from public.clinic_members where user_id = v_uid) then return json_build_object('error', 'Vous êtes déjà rattaché à un cabinet'); end if;
  if length(v_name) < 3 then return json_build_object('error', 'Nom du cabinet trop court (3 caractères minimum)'); end if;
  if coalesce(p_code, '') !~ '^\d{6}$' then return json_build_object('error', 'Le code doit comporter exactement 6 chiffres'); end if;
  if exists (select 1 from public.clinics where lower(btrim(name)) = lower(v_name)) then
    return json_build_object('error', 'Ce cabinet existe déjà : choisissez « Rejoindre » et saisissez son code');
  end if;
  v_first := not exists (select 1 from public.clinics);
  insert into public.clinics (name, join_code_hash, created_by)
    values (v_name, extensions.crypt(p_code, extensions.gen_salt('bf')), v_uid) returning id into v_id;
  insert into public.clinic_members (user_id, clinic_id, role, display_name) values (v_uid, v_id, 'admin', nullif(btrim(p_display_name), ''));
  -- Le tout premier cabinet récupère les données saisies avant le passage en multi-cabinets
  if v_first then
    update public.products  set clinic_id = v_id where clinic_id is null;
    update public.lots      set clinic_id = v_id where clinic_id is null;
    update public.movements set clinic_id = v_id where clinic_id is null;
  end if;
  return json_build_object('id', v_id, 'name', v_name, 'role', 'admin');
end $$;

-- Rejoindre un cabinet existant avec son code : 5 essais ratés max par utilisateur et 20 par cabinet, par quart d'heure
create or replace function public.join_clinic(p_name text, p_code text, p_display_name text default null)
returns json language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_c public.clinics%rowtype;
begin
  if v_uid is null then return json_build_object('error', 'Non connecté'); end if;
  if exists (select 1 from public.clinic_members where user_id = v_uid) then return json_build_object('error', 'Vous êtes déjà rattaché à un cabinet'); end if;
  if (select count(*) from public.clinic_join_attempts where user_id = v_uid and not success and at > now() - interval '15 minutes') >= 5 then
    return json_build_object('error', 'Trop d''essais incorrects : réessayez dans 15 minutes');
  end if;
  select * into v_c from public.clinics where lower(btrim(name)) = lower(btrim(coalesce(p_name, '')));
  if v_c.id is not null and (select count(*) from public.clinic_join_attempts where clinic_id = v_c.id and not success and at > now() - interval '15 minutes') >= 20 then
    return json_build_object('error', 'Trop d''essais sur ce cabinet : réessayez dans 15 minutes');
  end if;
  if v_c.id is null or coalesce(p_code, '') !~ '^\d{6}$' or v_c.join_code_hash <> extensions.crypt(p_code, v_c.join_code_hash) then
    insert into public.clinic_join_attempts (user_id, clinic_id, success) values (v_uid, v_c.id, false);
    return json_build_object('error', 'Nom de cabinet ou code incorrect');
  end if;
  insert into public.clinic_join_attempts (user_id, clinic_id, success) values (v_uid, v_c.id, true);
  insert into public.clinic_members (user_id, clinic_id, role, display_name) values (v_uid, v_c.id, 'member', nullif(btrim(p_display_name), ''));
  return json_build_object('id', v_c.id, 'name', v_c.name, 'role', 'member');
end $$;

-- Cabinet de l'utilisateur connecté (null s'il n'en a pas)
create or replace function public.my_clinic()
returns json language sql stable security definer set search_path = '' as $$
  select json_build_object('id', c.id, 'name', c.name, 'role', m.role, 'display_name', m.display_name,
           'members', (select count(*) from public.clinic_members x where x.clinic_id = c.id))
  from public.clinic_members m join public.clinics c on c.id = m.clinic_id
  where m.user_id = auth.uid()
$$;

-- Changer le code du cabinet (administrateur uniquement)
create or replace function public.change_clinic_code(p_code text)
returns json language plpgsql security definer set search_path = '' as $$
declare v_m public.clinic_members%rowtype;
begin
  select * into v_m from public.clinic_members where user_id = auth.uid();
  if v_m.user_id is null or v_m.role <> 'admin' then return json_build_object('error', 'Réservé à l''administrateur du cabinet'); end if;
  if coalesce(p_code, '') !~ '^\d{6}$' then return json_build_object('error', 'Le code doit comporter exactement 6 chiffres'); end if;
  update public.clinics set join_code_hash = extensions.crypt(p_code, extensions.gen_salt('bf')) where id = v_m.clinic_id;
  return json_build_object('ok', true);
end $$;

-- Mettre à jour son prénom
create or replace function public.set_display_name(p_name text)
returns json language sql security definer set search_path = '' as $$
  update public.clinic_members set display_name = nullif(btrim(p_name), '') where user_id = auth.uid();
  select json_build_object('ok', true);
$$;

revoke execute on function public.create_clinic(text, text, text), public.join_clinic(text, text, text), public.my_clinic(),
  public.change_clinic_code(text), public.set_display_name(text), public.current_clinic() from public, anon;
grant execute on function public.create_clinic(text, text, text), public.join_clinic(text, text, text), public.my_clinic(),
  public.change_clinic_code(text), public.set_display_name(text), public.current_clinic() to authenticated;
