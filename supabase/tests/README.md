# Tests serveur — Arena Game Hub

Ce dossier contient des tests d'intégration SQL pour les fonctions `SECURITY DEFINER`
les plus sensibles du projet (auth/rôles, messagerie mineurs/majeurs, validation des
résultats, litiges).

## Pourquoi du SQL et pas un framework de test classique (Jest, Vitest…)

Il n'existe aujourd'hui aucune API applicative : toute la logique métier vit dans des
fonctions PostgreSQL exposées via PostgREST (RPC). Le seul moyen de tester cette
logique directement est donc de l'appeler en SQL, dans un contexte qui simule un
utilisateur authentifié (`set_config('request.jwt.claim.sub', ...)`), puis de vérifier
le résultat et l'état de la base.

## `critical_functions_test.sql`

Couvre : garde d'âge à l'inscription (moins de 16 ans refusé), calcul de `is_minor`,
`is_admin()`/`has_role()`, `admin_set_role` (octroi/révocation, refus pour un non-admin),
`open_dm` (refus envers soi-même, refus mineur↔majeur, autorisé majeur↔majeur),
`staff_set_result` (refus pour un non-staff, clôture correcte d'une compétition),
`resolve_dispute` (refus pour un non-staff, correction de score).

Tout tourne dans **une seule transaction terminée par `ROLLBACK`** : aucune donnée de
test ne persiste, succès ou échec. Chaque test réussi affiche une ligne `Txx OK` ;
un échec lève une exception `ÉCHEC Txx` explicite qui interrompt le script.

**Comment le lancer** : coller le contenu dans le SQL Editor du dashboard Supabase du
projet, et exécuter. Lancé manuellement le 2026-12-11 contre le projet
`jabjjmdzduvfvtdoaexr` : les 13 tests passent, base vérifiée vide ensuite.

**Limite connue** : cet environnement d'audit n'a pas accès à `psql` ni à la CLI
Supabase avec accès réseau au projet distant, donc ce fichier n'est pas encore relié
au pipeline CI GitHub Actions (`.github/workflows/android-apk.yml`, qui ne construit
que l'APK). Pour l'automatiser, ajouter un job CI séparé qui installe la CLI Supabase,
se connecte au projet via un secret GitHub (`SUPABASE_ACCESS_TOKEN` / `SUPABASE_DB_URL`)
et lance ce fichier avec `psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/critical_functions_test.sql`.

## Étendre la suite

Fonctions encore non couvertes par un test automatisé (parmi les ~64 restantes sur 85) :
en priorité `submit_result` (double soumission concordante/conflictuelle), `redeem_organizer_code`,
`anonymize_my_account`, `can_see_arena_id`, et les fonctions de tirage (`generate_draw`, `build_ko`).
