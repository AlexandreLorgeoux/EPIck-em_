# CLAUDE.md

Project rules shared by every AI assistant are in AGENTS.md: read them first.

@AGENTS.md

## Working with the team

- Answer in French; code, comments, commits and docs stay in English.
- Commit and push only when asked. Never commit on `main` or `dev`: create
  the branch first, from an up-to-date `origin/dev`.
- Commits are authored by the student who asked, with their git identity.
  Never add a `Co-Authored-By` line, a "Generated with" line or any mention
  of an AI tool, in commits, pull requests or files.
- GitHub pre-fills a pull request title with the branch name: give the
  title in the commit format, and an English description with a summary,
  the tests and `Closes #n`. Pull requests target `dev`, where `Closes`
  does not close the issue: remind to close it by hand.
- Before saying a ticket is done, give its acceptance criteria one by one
  with their state, and say what was not done or not checked.

## Secrets and data

- Never print, copy or commit the values of `.env` (`DATABASE_URL`,
  `AUTH_SECRET`, `ADMIN_*`, `POSTGRES_*`, `STARTGG_API_TOKEN`). Never edit
  `.env`; `.env.example` lists the variables.
- Demo and test data are fictitious: invented teams, players and emails
  (`*.test` domains).

## Database

- Never run `prisma migrate reset` or drop the dev database. Schema changes
  go in a new migration (`npm run db:migrate -w apps/api`); never edit one
  that is applied.
- After a schema change, this must print an empty migration (in
  `apps/api`):

  ```sh
  npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script
  ```

- `docker compose up --build` applies migrations by itself (`migrate`
  service); with `npm run dev:api`, run `npm run db:deploy -w apps/api`.
- e2e tests use the `<db>_test` database and reset it: never point them at
  the dev database.

## Checks before handing work back

Run from the repository root unless said otherwise:

```sh
npm run typecheck && npm run lint
npx prettier --check apps/api/src apps/api/test apps/web/src
npm test                       # api (Jest) and web (Jest + axe)
npm run test:e2e -w apps/api   # needs `docker compose up -d db`
```

- A web change is checked in the browser too, at 390 px wide: no
  horizontal scroll, keyboard reachable, text alternative for brackets.
- When commits are split, each one must compile on its own (`tsc` for api
  and web). In a fresh worktree, run `npx prisma generate` in `apps/api`
  and `npx next typegen` in `apps/web` first.

## Pitfalls

- npm 10 rewrites `package-lock.json` on `npm install` (drops `libc`
  entries): restore it with `git checkout -- package-lock.json` unless a
  dependency change was asked.
- Prettier finds no files when run from a subfolder with root paths: run it
  from the workspace (`apps/api`, `apps/web`) or the root with full paths.
- Derived tables (`slot_assignment`, `match_outcome`, `stage_standing`,
  prediction points) refuse writes outside the recalculation: change the
  engine or `BracketRecomputeService`, never the rows.
