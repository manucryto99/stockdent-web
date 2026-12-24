-- StockDent v2.28 — la suppression d'un cabinet (ou du compte de son dernier membre) était bloquée par ses fournisseurs :
-- la table suppliers était la seule sans « on delete cascade ». Aucune donnée n'est modifiée.
alter table public.suppliers drop constraint if exists suppliers_clinic_id_fkey,
  add constraint suppliers_clinic_id_fkey foreign key (clinic_id) references public.clinics(id) on delete cascade;
