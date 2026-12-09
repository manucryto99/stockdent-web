-- StockDent : ménage des droits d'exécution (recommandations de sécurité Supabase)
-- Personne de non connecté (anon) ne peut appeler les fonctions ; les connectés n'ont accès qu'aux fonctions utilisées par l'appli.
do $$
declare f record;
  keep text[] := array['admin_clear_contributions','admin_growth','admin_name_info','admin_set_name','admin_set_plan','admin_stats',
    'catalog_count','change_clinic_code','clinic_team','create_clinic','current_clinic','current_clinic_writable','delete_my_account',
    'find_product_name','is_platform_admin','join_clinic','leave_clinic','list_clinics','my_alert_history','my_clinic','record_my_alerts',
    'remove_member','rename_clinic','search_clinics','set_clinic_listed','set_display_name','set_member_role','shared_count','shared_stats'];
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prokind = 'f' loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    if f.proname = any(keep) then execute format('grant execute on function %s to authenticated', f.sig);
    else execute format('revoke execute on function %s from authenticated', f.sig); end if;
  end loop;
end $$;
-- Les nouvelles fonctions ne seront plus exécutables par défaut par tout le monde
alter default privileges in schema public revoke execute on functions from public, anon;
