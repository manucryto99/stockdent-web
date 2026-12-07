-- StockDent v1.6 : essai gratuit par cabinet, gestion de l'équipe, suppression de compte

-- 1. Abonnement rattaché au cabinet
alter table public.clinics add column if not exists plan text not null default 'trial';
alter table public.clinics add column if not exists trial_ends_at timestamptz not null default (now() + interval '14 days');
alter table public.clinics add column if not exists paid_until timestamptz;
alter table public.clinics drop constraint if exists clinics_plan_check;
alter table public.clinics add constraint clinics_plan_check check (plan in ('trial', 'paid', 'free'));
-- Cabinet pilote existant : offert
update public.clinics set plan = 'free' where created_at < '2026-12-07';

-- État d'accès : free (offert), active (payé), trial (essai en cours), expired
create or replace function public.clinic_access(p_clinic uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case when c.plan = 'free' then 'free'
              when c.paid_until is not null and c.paid_until > now() then 'active'
              when c.trial_ends_at > now() then 'trial'
              else 'expired' end
  from public.clinics c where c.id = p_clinic
$$;
create or replace function public.current_clinic_writable() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.clinic_access(public.current_clinic()) <> 'expired', false)
$$;

-- 2. Lecture toujours permise (export possible), écriture seulement si l'accès est valide
do $$
declare t text;
begin
  foreach t in array array['products', 'lots', 'movements', 'catalog'] loop
    execute format('drop policy if exists "clinic %1$s" on public.%1$I', t);
    execute format('drop policy if exists "clinic read %1$s" on public.%1$I', t);
    execute format('drop policy if exists "clinic insert %1$s" on public.%1$I', t);
    execute format('drop policy if exists "clinic update %1$s" on public.%1$I', t);
    execute format('drop policy if exists "clinic delete %1$s" on public.%1$I', t);
    execute format('create policy "clinic read %1$s" on public.%1$I for select to authenticated using (clinic_id = (select public.current_clinic()))', t);
    execute format('create policy "clinic insert %1$s" on public.%1$I for insert to authenticated with check (clinic_id = (select public.current_clinic()) and (select public.current_clinic_writable()))', t);
    execute format('create policy "clinic update %1$s" on public.%1$I for update to authenticated using (clinic_id = (select public.current_clinic()) and (select public.current_clinic_writable())) with check (clinic_id = (select public.current_clinic()))', t);
    execute format('create policy "clinic delete %1$s" on public.%1$I for delete to authenticated using (clinic_id = (select public.current_clinic()) and (select public.current_clinic_writable()))', t);
  end loop;
end $$;

-- 3. Mon cabinet, avec l'état de l'abonnement
create or replace function public.my_clinic()
returns json language sql stable security definer set search_path = '' as $$
  select json_build_object('id', c.id, 'name', c.name, 'role', m.role, 'display_name', m.display_name,
           'members', (select count(*) from public.clinic_members x where x.clinic_id = c.id),
           'access', public.clinic_access(c.id), 'plan', c.plan,
           'trial_ends_at', c.trial_ends_at, 'paid_until', c.paid_until)
  from public.clinic_members m join public.clinics c on c.id = m.clinic_id
  where m.user_id = auth.uid()
$$;

-- 4. Équipe du cabinet
create or replace function public.clinic_team()
returns json language sql stable security definer set search_path = '' as $$
  select coalesce(json_agg(json_build_object('user_id', m.user_id, 'email', u.email, 'display_name', m.display_name,
           'role', m.role, 'joined_at', m.joined_at, 'me', m.user_id = auth.uid()) order by m.joined_at), '[]'::json)
  from public.clinic_members m join auth.users u on u.id = m.user_id
  where m.clinic_id = public.current_clinic()
$$;

create or replace function public.set_member_role(p_user uuid, p_role text)
returns json language plpgsql security definer set search_path = '' as $$
declare v_clinic uuid := public.current_clinic();
begin
  if not exists (select 1 from public.clinic_members where user_id = auth.uid() and role = 'admin') then
    return json_build_object('error', 'Réservé à l''administrateur du cabinet'); end if;
  if p_role not in ('admin', 'member') then return json_build_object('error', 'Rôle inconnu'); end if;
  if not exists (select 1 from public.clinic_members where user_id = p_user and clinic_id = v_clinic) then
    return json_build_object('error', 'Membre introuvable'); end if;
  if p_role = 'member' and (select count(*) from public.clinic_members where clinic_id = v_clinic and role = 'admin' and user_id <> p_user) = 0 then
    return json_build_object('error', 'Le cabinet doit garder au moins un administrateur'); end if;
  update public.clinic_members set role = p_role where user_id = p_user and clinic_id = v_clinic;
  return json_build_object('ok', true);
end $$;

create or replace function public.remove_member(p_user uuid)
returns json language plpgsql security definer set search_path = '' as $$
declare v_clinic uuid := public.current_clinic();
begin
  if not exists (select 1 from public.clinic_members where user_id = auth.uid() and role = 'admin') then
    return json_build_object('error', 'Réservé à l''administrateur du cabinet'); end if;
  if p_user = auth.uid() then return json_build_object('error', 'Utilisez « Quitter le cabinet »'); end if;
  delete from public.clinic_members where user_id = p_user and clinic_id = v_clinic;
  return json_build_object('ok', true);
end $$;

-- Quitter : le dernier membre supprime le cabinet et ses données ; un admin doit d'abord en nommer un autre
create or replace function public.leave_clinic()
returns json language plpgsql security definer set search_path = '' as $$
declare v_m public.clinic_members%rowtype; v_others int;
begin
  select * into v_m from public.clinic_members where user_id = auth.uid();
  if v_m.user_id is null then return json_build_object('ok', true); end if;
  select count(*) into v_others from public.clinic_members where clinic_id = v_m.clinic_id and user_id <> v_m.user_id;
  if v_others = 0 then
    delete from public.clinics where id = v_m.clinic_id;          -- cascade : membres, stock, catalogue, historique
    return json_build_object('ok', true, 'clinic_deleted', true);
  end if;
  if v_m.role = 'admin' and (select count(*) from public.clinic_members where clinic_id = v_m.clinic_id and role = 'admin' and user_id <> v_m.user_id) = 0 then
    return json_build_object('error', 'Nommez d''abord un autre administrateur du cabinet');
  end if;
  delete from public.clinic_members where user_id = v_m.user_id;
  return json_build_object('ok', true);
end $$;

-- Supprimer définitivement son compte
create or replace function public.delete_my_account()
returns json language plpgsql security definer set search_path = '' as $$
declare v_res json;
begin
  if auth.uid() is null then return json_build_object('error', 'Non connecté'); end if;
  v_res := public.leave_clinic();
  if v_res->>'error' is not null then return v_res; end if;
  delete from public.platform_admins where user_id = auth.uid();
  delete from auth.users where id = auth.uid();
  return json_build_object('ok', true);
end $$;

-- 5. Administration de la plateforme : statut des cabinets
create or replace function public.admin_set_plan(p_clinic uuid, p_action text)
returns json language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.platform_admins where user_id = auth.uid()) then
    return json_build_object('error', 'Accès réservé'); end if;
  if p_action = 'free' then update public.clinics set plan = 'free' where id = p_clinic;
  elsif p_action = 'month' then update public.clinics set plan = 'paid', paid_until = greatest(coalesce(paid_until, now()), now()) + interval '1 month' where id = p_clinic;
  elsif p_action = 'year' then update public.clinics set plan = 'paid', paid_until = greatest(coalesce(paid_until, now()), now()) + interval '1 year' where id = p_clinic;
  elsif p_action = 'trial' then update public.clinics set plan = 'trial', paid_until = null, trial_ends_at = greatest(trial_ends_at, now()) + interval '14 days' where id = p_clinic;
  elsif p_action = 'stop' then update public.clinics set plan = 'trial', paid_until = null, trial_ends_at = now() where id = p_clinic;
  else return json_build_object('error', 'Action inconnue'); end if;
  return json_build_object('ok', true);
end $$;

create or replace function public.admin_stats()
returns json language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.platform_admins where user_id = auth.uid()) then
    return json_build_object('error', 'Accès réservé');
  end if;
  return json_build_object(
    'users',            (select count(*) from auth.users),
    'users_with_clinic',(select count(*) from public.clinic_members),
    'users_7d',         (select count(*) from auth.users where created_at > now() - interval '7 days'),
    'users_30d',        (select count(*) from auth.users where created_at > now() - interval '30 days'),
    'clinics',          (select count(*) from public.clinics),
    'clinics_paid',     (select count(*) from public.clinics c where public.clinic_access(c.id) = 'active'),
    'clinics_trial',    (select count(*) from public.clinics c where public.clinic_access(c.id) = 'trial'),
    'clinics_30d',      (select count(*) from public.clinics where created_at > now() - interval '30 days'),
    'active_clinics_30d',(select count(distinct clinic_id) from public.movements where at > now() - interval '30 days'),
    'clinic_list', coalesce((select json_agg(x order by x.created_at desc) from (
        select c.id, c.name, c.created_at, public.clinic_access(c.id) as access, c.trial_ends_at, c.paid_until,
          (select count(*) from public.clinic_members m where m.clinic_id = c.id) as members,
          (select count(*) from public.products p where p.clinic_id = c.id) as products,
          (select count(*) from public.movements v where v.clinic_id = c.id and v.at > now() - interval '30 days') as moves_30d,
          (select max(v.at) from public.movements v where v.clinic_id = c.id) as last_activity
        from public.clinics c) x), '[]'::json),
    'user_list', coalesce((select json_agg(y order by y.created_at desc) from (
        select u.email, u.created_at, u.last_sign_in_at, c.name as clinic, m.role
        from auth.users u
        left join public.clinic_members m on m.user_id = u.id
        left join public.clinics c on c.id = m.clinic_id) y), '[]'::json)
  );
end $$;

revoke execute on function public.clinic_access(uuid), public.current_clinic_writable(), public.clinic_team(),
  public.set_member_role(uuid, text), public.remove_member(uuid), public.leave_clinic(), public.delete_my_account(),
  public.admin_set_plan(uuid, text) from public, anon;
grant execute on function public.clinic_access(uuid), public.current_clinic_writable(), public.clinic_team(),
  public.set_member_role(uuid, text), public.remove_member(uuid), public.leave_clinic(), public.delete_my_account(),
  public.admin_set_plan(uuid, text) to authenticated;
