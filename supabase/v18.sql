-- StockDent v1.8 : liste des cabinets (avec l'accord de l'administrateur)
alter table public.clinics add column if not exists listed boolean not null default false;

drop function if exists public.create_clinic(text, text, text);
create or replace function public.create_clinic(p_name text, p_code text, p_display_name text default null, p_listed boolean default false)
returns json language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_id uuid; v_first boolean; v_name text := btrim(coalesce(p_name, ''));
begin
  if v_uid is null then return json_build_object('error', 'Non connecté'); end if;
  if exists (select 1 from public.clinic_members where user_id = v_uid) then return json_build_object('error', 'Vous êtes déjà rattaché à un cabinet'); end if;
  if length(v_name) < 3 then return json_build_object('error', 'Nom du cabinet trop court (3 caractères minimum)'); end if;
  if length(v_name) > 80 then return json_build_object('error', 'Nom du cabinet trop long'); end if;
  if coalesce(p_code, '') !~ '^\d{6}$' then return json_build_object('error', 'Le code doit comporter exactement 6 chiffres'); end if;
  if exists (select 1 from public.clinics where lower(btrim(name)) = lower(v_name)) then
    return json_build_object('error', 'Ce cabinet existe déjà : choisissez « Rejoindre » et saisissez son code');
  end if;
  v_first := not exists (select 1 from public.clinics);
  insert into public.clinics (name, join_code_hash, created_by, listed)
    values (v_name, extensions.crypt(p_code, extensions.gen_salt('bf')), v_uid, coalesce(p_listed, false)) returning id into v_id;
  insert into public.clinic_members (user_id, clinic_id, role, display_name) values (v_uid, v_id, 'admin', nullif(btrim(p_display_name), ''));
  if v_first then
    update public.products  set clinic_id = v_id where clinic_id is null;
    update public.lots      set clinic_id = v_id where clinic_id is null;
    update public.movements set clinic_id = v_id where clinic_id is null;
  end if;
  return json_build_object('id', v_id, 'name', v_name, 'role', 'admin');
end $$;

create or replace function public.list_clinics()
returns json language sql stable security definer set search_path = '' as $$
  select case when auth.uid() is null then '[]'::json else
    coalesce((select json_agg(name order by lower(name)) from public.clinics where listed), '[]'::json) end
$$;

create or replace function public.set_clinic_listed(p_listed boolean)
returns json language plpgsql security definer set search_path = '' as $$
declare v_m public.clinic_members%rowtype;
begin
  select * into v_m from public.clinic_members where user_id = auth.uid();
  if v_m.user_id is null or v_m.role <> 'admin' then return json_build_object('error', 'Réservé à l''administrateur du cabinet'); end if;
  update public.clinics set listed = coalesce(p_listed, false) where id = v_m.clinic_id;
  return json_build_object('ok', true);
end $$;

create or replace function public.my_clinic()
returns json language sql stable security definer set search_path = '' as $$
  select json_build_object('id', c.id, 'name', c.name, 'role', m.role, 'display_name', m.display_name,
           'members', (select count(*) from public.clinic_members x where x.clinic_id = c.id),
           'access', public.clinic_access(c.id), 'plan', c.plan, 'listed', c.listed,
           'trial_ends_at', c.trial_ends_at, 'paid_until', c.paid_until)
  from public.clinic_members m join public.clinics c on c.id = m.clinic_id
  where m.user_id = auth.uid()
$$;

revoke execute on function public.create_clinic(text, text, text, boolean), public.list_clinics(), public.set_clinic_listed(boolean) from public, anon;
grant execute on function public.create_clinic(text, text, text, boolean), public.list_clinics(), public.set_clinic_listed(boolean) to authenticated;
