# AGENTS.md

Context and rules for AI assistants working on this repository. Keep it short
and factual; details live in `docs/`. Humans: see
[CONTRIBUTING.md](./CONTRIBUTING.md).

## Project

EPIck'em (brand name **Oracup**) is a tournament and live-prediction platform,
built by a group of 3 for the Epitech PGE5 professional project.

- **Admins** create tournaments (internal or imported from start.gg), enter
  results and settle disputes.
- **Players** register, alone or in teams, and play their matches.
- **Users** (spectators) predict matches, answer Pick'em questions and climb
  the rankings, live.

Main principle: each result moves the bracket, resolves the predictions and
updates the rankings, live, and a correction recomputes everything after it.

## Golden rules

- Own brand: no start.gg, Riot, Epitech or other third-party branding.
- No gambling: points, badges and titles only. No money, purchase or prize of
  value anywhere.
- start.gg: public data only, read-only, with a link to the source.
- Fictitious data only: no real players, teams or personal data, in the seed,
  the tests or the docs.
- Never commit secrets: `.env`, tokens, passwords. Never print them in logs.

## Stack and structure

npm workspaces monorepo, TypeScript everywhere (see `docs/0001-global-stack.md`).

| Path                       | What                                                              |
| -------------------------- | ----------------------------------------------------------------- |
| `apps/api`                 | NestJS API, Prisma 7 on PostgreSQL, server-sent events            |
| `apps/api/src/engine`      | Pure tournament and prediction logic, no database                 |
| `apps/api/src/tournaments` | Brackets, results, corrections, scoring, schedule, live events    |
| `apps/api/prisma`          | Schema and migrations; the client is generated to `src/generated` |
| `apps/api/test`            | End-to-end tests (Vitest, real database `<db>_test`)              |
| `apps/web`                 | Next.js 16 app router, Tailwind 4, Oracup design system           |
| `apps/web/src/lib`         | API client, auth, forms, live hooks, time zones, routes           |
| `docs/`                    | ADRs, data model, database schema, charter, design system         |

`apps/web/AGENTS.md` warns that this Next.js version differs from older ones:
read the docs in `node_modules/next/dist/docs/` before writing web code.

## Domain concepts

- A **tournament** has ordered **stages**; each stage has a **format**
  (single or double elimination, round robin, Swiss, free-for-all).
- A **match** has **slots** fed by a seed, the winner or loser of another
  match, or a rank in a previous stage. A match is played in **rounds**
  (best-of).
- **Raw tables** (results, predictions as entered) are append-only and the
  only source of truth. A correction is a new version with a reason.
- **Derived tables** (outcomes, slot assignments, prediction points) are
  written only by the recalculation, under `set_config('app.recompute', 'on',
true)`, and can be rebuilt from the raw data (`BracketRecomputeService`).
- Every result, correction, scoring or schedule change goes to the audit log.
- Predictions lock by the **server clock**, never the client's.

Details: `docs/data-model.md` (concepts, cascade) and
`docs/database-schema.md` (tables and endpoints).

## How a write flows

Every service that changes a result, the scoring, the schedule or the
bracket follows the same steps (see `match-results.service.ts`):

1. One transaction; `BracketRecomputeService.lock` takes the tournament's
   advisory lock first, then the checks read under it.
2. Raw write: a new version, never an update of the old one.
3. An entry in `score_audit_log`; its id is the version of the live events.
4. `recompute`: the engine replaces the derived rows (bracket, standings,
   prediction points). A full `rebuild` must give the same rows: e2e tests
   compare both.
5. After the commit, `TournamentEventsService.publish` tells the open pages
   (server-sent events) what to reload; the response is the new bracket.

## Adding a stage format

What the Swiss system (ticket #77) had to touch, as a checklist:

- Engine: a pure `src/engine/<format>.ts` with its `.spec.ts`; reuse
  `PlannedMatch`, `computeBracket` and `computeStandings`.
- Database: a new migration if the format stores more (enum values,
  columns); `stage.params` holds its settings.
- API: `BRACKET_FORMATS` and the DTO in `generate-bracket.dto.ts`,
  `BracketService.generate` and `get`, the format list and scoring round in
  `bracket-recompute.service.ts`, draws in `match-results.service.ts`, and
  `matchProgress` in `tournaments.service.ts` (when is it finished).
- Web: `BracketFormat` in `lib/api/models.ts`, `bracket-text.ts` (round
  names, announcements, champion), `bracket-switcher.tsx` (which view),
  the setup form in `app/admin/tournaments/[id]`, and French messages for
  the new API errors in `lib/forms/explain.ts`.
- Tests: an e2e file in `apps/api/test`, fixtures in
  `apps/web/src/test/bracket.ts`; docs in `docs/tournament-formats.md`.

## Tests and helpers

- API e2e: `test/test-app.ts` (`createTestApp`, `resetDatabase`,
  `signedInAs`); one database for all files, run one after the other.
- Web: `src/test/fake-api.ts` answers API calls, `src/test/bracket.ts`
  builds brackets (`singleElimination`, `roundRobin`, `swiss`),
  `src/test/axe.ts` checks accessibility, `src/test/toasts.tsx` reads
  toasts, `src/test/fake-event-source.ts` drives live events.

## Where the work is

- Tickets are GitHub issues, grouped by sprint milestone; a branch and a
  pull request per ticket.
- Which formats are done: the table at the top of
  `docs/tournament-formats.md`. Released changes: `CHANGELOG.md`.

## Conventions

- Commits: `<type>(<scope>): <subject>`, types `feat fix docs style refactor
perf test build ci revert`, scopes `api web mobile engine auth db startgg
docs deps`; subject in English, imperative, lowercase, 50 characters at
  most, no final period; the body explains why; footer `Refs #n`. One logical
  change per commit. The git hooks enforce it.
- Branches `<type>/<ticket>-<short-desc>` from `dev`; pull requests target
  `dev` and link their ticket.
- API: class-validator DTOs, errors per field, roles denied by default
  (`@Public`, `@Roles`).
- Web: user-facing text in French; code, comments and docs in English. Reuse
  the `oc-*` classes and tokens, `useApiForm`, toasts and `Dialog`.

## Commands

```sh
npm ci                            # install everything and the git hooks
npm run db:generate -w apps/api   # Prisma client
docker compose up -d db           # database
npm run db:migrate -w apps/api    # migrations
npm run db:seed -w apps/api       # demo data
npm run dev:api / npm run dev:web
npm run lint && npm run typecheck && npm test
npm run test:e2e -w apps/api
npm run build
npm run openapi -w apps/api       # docs/openapi.json, after an API change
docker compose up                 # the whole stack
```

## Quality requirements

- Accessibility, WCAG 2.2 AA: everything works with the keyboard and a screen
  reader; every bracket has a table alternative; no information by colour
  alone; 390 px and 200% zoom; `prefers-reduced-motion`; axe in the tests.
- Tests are part of the change: engine and services unit tests, API e2e
  tests, web component tests with Testing Library and axe.
- Security: permissions are checked on the server, never only in the UI.
- Errors are explained to the user in French, next to the field concerned,
  with a way to fix them.

## Do and don't

- Do read the surrounding code and match its style, naming and comment
  density.
- Do add or update tests and `docs/` with every change.
- Don't add a dependency without asking the team.
- Don't leave dead code, commented-out code or debug logs.
- Don't edit `.env`, generated files or applied migrations; add a new
  migration instead.
- Don't build the mobile app as a web wrapper: it must be native or
  cross-platform (`docs/0003-mobile-framework.md`).
