# Tests des parcours essentiels

L'appli réelle est pilotée dans Chromium (format mobile) face à une copie locale de la base : vrai PostgreSQL, vraies migrations de `supabase/`, PostgREST.
Seules la connexion (Auth) et les fonctions Edge sont simulées. Tout accès à la base de production fait échouer le test.

Prérequis : Node, PostgreSQL 16 (`PG_BIN` pour un autre emplacement) et [PostgREST](https://github.com/PostgREST/postgrest/releases) dans le `PATH` (ou `POSTGREST=/chemin`).

    cd tests && npm install && npx playwright install chromium
    npm test                  # tout
    npm test -- "sortie"      # seulement les tests dont le nom contient « sortie »

Nouvelle migration : ajouter son nom dans `MIGRATIONS` (`backend.js`).
