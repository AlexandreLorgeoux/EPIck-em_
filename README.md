# EPIck'em

Plateforme d'organisation de tournois et de pronostics en direct — projet
professionnel PGE5 (Epitech Paris, 2026–2027).

## À propos

EPIck'em réunit l'organisation de tournois (internes ou importés depuis
start.gg) et les pronostics du public façon Pick'em : arbres en temps réel,
Pick'em personnalisés, classements et dashboard en direct.

Monorepo contenant la plateforme web, le backend, l'application mobile et le
simulateur. Stack et architecture détaillées dans `/docs` (à venir).

## Statut

Projet en cours de démarrage (sprint 1). Installation, lancement et tests
seront documentés ici au fur et à mesure que le squelette technique se met en
place.

Follow-up testtttttt

## Configuration

Copier `.env.example` en `.env` et renseigner les valeurs (voir les
commentaires du fichier). Ne jamais committer de fichier `.env`.

## Démo

`npm run db:seed -w apps/api` (ou `docker compose --profile demo run --rm seed`
avec Docker) remplace les données de démo : un tournoi par format (élimination
directe, poules puis double élimination avec un match en direct, système
suisse, FFA), à moitié joués, avec des pronostics. Tout est fictif. Le relancer
repart de zéro sans rien dupliquer. Détails :
[docs/database-schema.md](./docs/database-schema.md#demo-data).

Pour voir les animations des pronostics, en local seulement : `docker compose
up --build -d`, `npm ci`, `npm run build -w apps/api`, puis
`npm run demo:animations`. La commande crée un tournoi fictif, donne le compte
à utiliser et entre un résultat à chaque appui sur Entrée.

| Compte | Rôle | Mot de passe en local | En production |
| --- | --- | --- | --- |
| `admin@demo.oracup.test` | admin : saisie des résultats | `oracup-admin-demo` | `DEMO_ADMIN_PASSWORD` |
| `spectateur@demo.oracup.test` | spectateur, avec des pronostics | `oracup-spectateur-demo` | `DEMO_USER_PASSWORD` |

En production (`NODE_ENV=production`), les mots de passe viennent uniquement
des variables d'environnement : sans elles, le compte n'est pas créé.

## API

La référence de l'API est servie par l'API elle-même : Swagger UI sur
`http://localhost:4000/docs` (ou `/api/docs` à travers le site), et le
document OpenAPI sur `/docs-json`. Une copie est versionnée dans
[docs/openapi.json](./docs/openapi.json) ; détails dans
[docs/api-reference.md](./docs/api-reference.md).

## Contribuer

Installation pas à pas, stratégie de branches, convention de commits et
règles de revue : [CONTRIBUTING.md](./CONTRIBUTING.md). Merci de respecter le
[code de conduite](./CODE_OF_CONDUCT.md). Les changements de chaque version
sont listés dans le [CHANGELOG](./CHANGELOG.md).

## Utilisation de l'IA

L'équipe utilise des assistants de code basés sur l'IA générative, comme le
permet le sujet, pour :

- écrire du code et des tests à partir des tickets ;
- relire du code ;
- rédiger des brouillons de documentation et de tickets ;
- explorer une bibliothèque ou une API inconnue.

Chaque ligne fusionnée est relue, comprise et testée par un membre de
l'équipe, qui en reste responsable. Le fichier [AGENTS.md](./AGENTS.md) donne
à ces assistants le contexte et les règles du projet.

## Licence

Voir [LICENSE](./LICENSE) (MIT).
