-- Arena Game Hub — tests d'intégration des fonctions serveur critiques
-- (garde d'âge à l'inscription, rôles/admin, restriction de messagerie mineur/majeur,
--  validation de résultat par le staff, résolution de litige).
--
-- Comment l'utiliser :
--   - Coller tout le fichier dans le SQL Editor de Supabase (ou l'exécuter via `psql`) et lancer.
--   - Tout tourne dans UNE SEULE transaction qui se termine par ROLLBACK : aucune donnée de test
--     ne reste dans la base, que les tests réussissent ou échouent.
--   - Chaque test réussi imprime une ligne "Txx OK". Si un test échoue, l'exception interrompt
--     immédiatement le bloc avec le message 'ÉCHEC Txx' correspondant.
--
-- Limite connue de cet environnement d'audit : pas d'accès à `psql`/la CLI Supabase depuis le
-- pipeline CI GitHub Actions de ce dépôt pour l'instant, donc ce fichier n'est pas (encore)
-- branché automatiquement dessus — il doit être lancé manuellement (SQL Editor Supabase) jusqu'à
-- ce qu'un step CI avec accès réseau au projet Supabase soit ajouté.
--
-- Exécuté manuellement le 2026-12-11 via l'outil MCP Supabase (execute_sql) contre le projet
-- jabjjmdzduvfvtdoaexr : les 13 tests passent, et la base a été vérifiée vide de toute donnée
-- de test après coup (ROLLBACK confirmé).

begin;

do $$
declare
  v_admin     uuid := gen_random_uuid();
  v_organizer uuid := gen_random_uuid();
  v_adult_a   uuid := gen_random_uuid();
  v_adult_b   uuid := gen_random_uuid();
  v_minor     uuid := gen_random_uuid();
  v_comp      uuid;
  v_match     uuid;
  v_dispute   uuid;
  v_dm        uuid;
  v_is_minor  boolean;
begin
  -- Fixtures : comptes créés via le vrai trigger de signup (handle_new_user), pas des inserts
  -- directs dans profiles — on teste ainsi la vraie logique d'inscription, pas une approximation.
  insert into auth.users (id, email, raw_user_meta_data) values
    (v_admin,     'test_admin@test.arena',     jsonb_build_object('birth_date','1990-01-01','username','test_admin')),
    (v_organizer, 'test_org@test.arena',       jsonb_build_object('birth_date','1990-01-01','username','test_org')),
    (v_adult_a,   'test_adult_a@test.arena',   jsonb_build_object('birth_date','1995-01-01','username','test_adult_a')),
    (v_adult_b,   'test_adult_b@test.arena',   jsonb_build_object('birth_date','1996-01-01','username','test_adult_b')),
    (v_minor,     'test_minor@test.arena',     jsonb_build_object('birth_date', (current_date - interval '17 years')::text, 'username','test_minor'));

  insert into public.user_roles(user_id, role, granted_by) values (v_admin, 'admin', v_admin);
  raise notice 'T1 OK : les profils de test ont été créés via handle_new_user';

  -- T2 : garde d'âge à l'inscription (moins de 16 ans) ---------------------------------
  begin
    insert into auth.users (id, email, raw_user_meta_data) values
      (gen_random_uuid(), 'test_too_young@test.arena', jsonb_build_object('birth_date', (current_date - interval '15 years')::text, 'username','test_tooyoung'));
    raise exception 'ÉCHEC T2 : un compte de 15 ans a été créé alors que min_age=16';
  exception when others then
    if sqlerrm like 'Arena est réservé%' then raise notice 'T2 OK : inscription refusée pour un utilisateur de 15 ans (%).', sqlerrm;
    else raise; end if;
  end;

  -- T3 : is_minor calculé correctement --------------------------------------------------
  select is_minor into v_is_minor from public.profiles where id = v_adult_a;
  if v_is_minor is not false then raise exception 'ÉCHEC T3a : test_adult_a devrait être is_minor=false'; end if;
  select is_minor into v_is_minor from public.profiles where id = v_minor;
  if v_is_minor is not true then raise exception 'ÉCHEC T3b : test_minor (17 ans) devrait être is_minor=true'; end if;
  raise notice 'T3 OK : is_minor correctement calculé (adulte=false, mineur=true)';

  -- T4 : is_admin() distingue admin et non-admin ----------------------------------------
  perform set_config('request.jwt.claim.sub', v_adult_a::text, true);
  if public.is_admin() then raise exception 'ÉCHEC T4a : test_adult_a ne devrait pas être admin'; end if;
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  if not public.is_admin() then raise exception 'ÉCHEC T4b : test_admin devrait être admin'; end if;
  raise notice 'T4 OK : is_admin() distingue correctement admin et non-admin';

  -- T5 : admin_set_role refuse un appelant non-admin ------------------------------------
  begin
    perform set_config('request.jwt.claim.sub', v_adult_a::text, true);
    perform public.admin_set_role(v_adult_b, 'admin', true);
    raise exception 'ÉCHEC T5 : admin_set_role a accepté un appelant non-admin';
  exception when others then
    if sqlerrm = 'Non autorisé' then raise notice 'T5 OK : admin_set_role refuse un appelant non-admin';
    else raise; end if;
  end;

  -- T6 : admin_set_role accorde et révoque correctement un rôle (appelant admin) --------
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform public.admin_set_role(v_adult_b, 'organizer', true);
  if not public.has_role('organizer', v_adult_b) then raise exception 'ÉCHEC T6a : le rôle organizer n''a pas été accordé'; end if;
  perform public.admin_set_role(v_adult_b, 'organizer', false);
  if public.has_role('organizer', v_adult_b) then raise exception 'ÉCHEC T6b : le rôle organizer n''a pas été révoqué'; end if;
  raise notice 'T6 OK : admin_set_role accorde et révoque correctement un rôle';

  -- T7 : open_dm refuse une conversation avec soi-même ----------------------------------
  begin
    perform set_config('request.jwt.claim.sub', v_adult_a::text, true);
    perform public.open_dm(v_adult_a);
    raise exception 'ÉCHEC T7 : open_dm a accepté une conversation avec soi-même';
  exception when others then
    if sqlerrm = 'Impossible' then raise notice 'T7 OK : open_dm refuse une conversation avec soi-même';
    else raise; end if;
  end;

  -- T8 : open_dm refuse entre un mineur et un majeur ------------------------------------
  begin
    perform set_config('request.jwt.claim.sub', v_adult_a::text, true);
    perform public.open_dm(v_minor);
    raise exception 'ÉCHEC T8 : open_dm a autorisé une conversation entre un majeur et un mineur';
  exception when others then
    if sqlerrm like 'Messages privés non disponibles%' then raise notice 'T8 OK : open_dm bloque majeur<->mineur';
    else raise; end if;
  end;

  -- T9 : open_dm autorise deux majeurs ---------------------------------------------------
  perform set_config('request.jwt.claim.sub', v_adult_a::text, true);
  v_dm := public.open_dm(v_adult_b);
  if v_dm is null then raise exception 'ÉCHEC T9 : open_dm aurait dû renvoyer un canal pour deux majeurs'; end if;
  raise notice 'T9 OK : open_dm autorise deux majeurs (canal %)', v_dm;

  -- Fixtures compétition/match (finale 1 tour, 2 joueurs) pour T10-T13 -------------------
  insert into public.competitions (organizer_id, game_id, name, start_at, max_players, format, match_preset, status)
    values (v_organizer, 'efb', 'Test E2E', now() - interval '1 hour', 2, 'elim', 's', 'ongoing')
    returning id into v_comp;
  insert into public.matches (competition_id, phase, round_index, match_index, player_a, player_b, ready_both_at)
    values (v_comp, 'elim', 0, 0, v_adult_a, v_adult_b, now())
    returning id into v_match;

  -- T10 : staff_set_result refuse un non-staff -------------------------------------------
  begin
    perform set_config('request.jwt.claim.sub', v_adult_a::text, true);
    perform public.staff_set_result(v_match, 2, 1);
    raise exception 'ÉCHEC T10 : staff_set_result a accepté un joueur non-staff';
  exception when others then
    if sqlerrm = 'Non autorisé' then raise notice 'T10 OK : staff_set_result refuse un non-staff';
    else raise; end if;
  end;

  -- T11 : staff_set_result (organisateur) enregistre le résultat et clôture la compétition
  perform set_config('request.jwt.claim.sub', v_organizer::text, true);
  perform public.staff_set_result(v_match, 2, 1);
  if not exists(select 1 from public.matches where id=v_match and winner_id=v_adult_a and score_a=2 and score_b=1) then
    raise exception 'ÉCHEC T11 : le résultat n''a pas été enregistré correctement par le staff';
  end if;
  if not exists(select 1 from public.competitions where id=v_comp and status='finished' and champion_id=v_adult_a) then
    raise exception 'ÉCHEC T11b : la compétition (finale 1 tour) n''a pas été clôturée avec le bon vainqueur';
  end if;
  raise notice 'T11 OK : staff_set_result enregistre le résultat et clôture correctement la compétition';

  -- T12 : resolve_dispute refuse un non-staff --------------------------------------------
  insert into public.disputes (match_id, opened_by, reason) values (v_match, v_adult_b, 'Score contesté pour le test') returning id into v_dispute;
  begin
    perform set_config('request.jwt.claim.sub', v_adult_b::text, true);
    perform public.resolve_dispute(v_dispute, true, 1, 2);
    raise exception 'ÉCHEC T12 : resolve_dispute a accepté un joueur non-staff';
  exception when others then
    if sqlerrm = 'Non autorisé' then raise notice 'T12 OK : resolve_dispute refuse un non-staff';
    else raise; end if;
  end;

  -- T13 : resolve_dispute (staff) corrige le score contesté ------------------------------
  perform set_config('request.jwt.claim.sub', v_organizer::text, true);
  perform public.resolve_dispute(v_dispute, true, 1, 2);
  if not exists(select 1 from public.matches where id=v_match and winner_id=v_adult_b and score_a=1 and score_b=2) then
    raise exception 'ÉCHEC T13 : resolve_dispute n''a pas corrigé le score comme attendu';
  end if;
  raise notice 'T13 OK : resolve_dispute corrige correctement le score contesté';

  raise notice '=== TOUS LES TESTS ONT RÉUSSI (13/13) ===';
end;
$$;

rollback;
