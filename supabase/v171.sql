-- StockDent v1.7.1 : l'administrateur peut renommer son cabinet
create or replace function public.rename_clinic(p_name text)
returns json language plpgsql security definer set search_path = '' as $$
declare v_m public.clinic_members%rowtype; v_name text := btrim(coalesce(p_name, ''));
begin
  select * into v_m from public.clinic_members where user_id = auth.uid();
  if v_m.user_id is null or v_m.role <> 'admin' then return json_build_object('error', 'Réservé à l''administrateur du cabinet'); end if;
  if length(v_name) < 3 then return json_build_object('error', 'Nom du cabinet trop court (3 caractères minimum)'); end if;
  if length(v_name) > 80 then return json_build_object('error', 'Nom du cabinet trop long'); end if;
  if exists (select 1 from public.clinics where lower(btrim(name)) = lower(v_name) and id <> v_m.clinic_id) then
    return json_build_object('error', 'Un autre cabinet porte déjà ce nom'); end if;
  update public.clinics set name = v_name where id = v_m.clinic_id;
  return json_build_object('ok', true, 'name', v_name);
end $$;
revoke execute on function public.rename_clinic(text) from public, anon;
grant execute on function public.rename_clinic(text) to authenticated;
