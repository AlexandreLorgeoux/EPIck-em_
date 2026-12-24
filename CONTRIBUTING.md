# Contributing to EPIck'em

Thanks for helping. This guide covers everything you need to go from a fresh
clone to a merged pull request. Please also read the
[code of conduct](./CODE_OF_CONDUCT.md).

## Set up

Requirements: Node.js 20 or later with **npm 11** (Node 24 ships it; npm 10
fails on this lockfile), and Docker.

```sh
cp .env.example .env              # then fill in the values, see the comments
npm ci                            # installs every workspace and the git hooks
npm run db:generate -w apps/api   # generate the Prisma client
docker compose up -d db           # PostgreSQL on localhost:5432
npm run db:migrate -w apps/api    # apply the migrations
npm run db:seed -w apps/api       # fictitious demo data
npm run dev:api                   # API on http://localhost:4000
npm run dev:web                   # web app on http://localhost:3000
```

`docker compose up` runs the whole stack (database, migrations, API, web)
without Node on your machine. Adminer is on http://localhost:8080 to inspect
the database.

Never commit a `.env` file, a token or a password.

## Everyday commands

| Command                        | What it does                                     |
| ------------------------------ | ------------------------------------------------ |
| `npm run lint`                 | Lint every workspace                             |
| `npm run typecheck`            | Type check every workspace                       |
| `npm test`                     | Unit and component tests of every workspace      |
| `npm run test:e2e -w apps/api` | API end-to-end tests on the `<db>_test` database |
| `npm run format`               | Format the code with Prettier                    |
| `npm run build`                | Build every workspace                            |

## Branch strategy

- `main`: what is released and deployed. Updated from `dev` at the end of each
  sprint, then tagged. Nobody pushes to it directly.
- `dev`: integration branch. Every pull request targets `dev`.
- Work branches start from an up-to-date `dev` and are named
  `<type>/<ticket>-<short-desc>`, for example `feat/75-double-elimination`.

## Commits

We follow [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<scope>): <subject>

<body: why the change is needed>

Refs #<ticket>
```

- **Types:** `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`,
  `build`, `ci`, `revert`.
- **Scopes (optional):** `api`, `web`, `mobile`, `engine`, `auth`, `db`,
  `startgg`, `docs`, `deps`.
- **Subject:** English, imperative, lowercase, no final period, 50 characters
  at most.
- One logical change per commit, no emojis. Use `Closes #n` in the footer of
  the commit or pull request that finishes a ticket.

The git hooks check this for you:

- **pre-commit** formats the staged files with Prettier and lints them
  (ESLint for the web app, oxlint for the API).
- **commit-msg** rejects a message that breaks the convention.

Do not bypass them with `--no-verify`. If a hook is wrong, fix the hook.

## Pull requests

1. Open the pull request against `dev`, with a title that follows the commit
   format and the template filled in.
2. Link the ticket (`Closes #n`) and move it to "In review" on the board.
3. The CI (lint, type check, unit tests, e2e tests, build) must be green.
4. Another member reviews it. Reviewers check the behaviour, the tests, the
   accessibility and the docs, not only the code style.
5. Once approved, the author merges with "Rebase and merge" so every small
   commit stays readable on `dev`, then deletes the branch.

## Definition of done

A ticket is done when:

- every acceptance criterion of the ticket is met;
- new behaviour is covered by tests, and the whole suite passes in the CI;
- screens work with the keyboard and a screen reader, at 390 px and 200% zoom,
  and pass axe (WCAG 2.2 AA);
- errors are explained to the user in French, next to the field concerned;
- `docs/` is updated when the data model, an API or a behaviour changes;
- the change is merged into `dev` and the ticket is closed.

## Issues

- Use the templates (bug or feature). Each issue has an owner, a sprint
  milestone, a status on the board, a type label (`enhancement`, `bug`,
  `documentation`, `accessibility`), the areas it touches (`frontend`,
  `backend`, `devops`, `mobile`), a size and a priority.
- `good first issue` marks tickets small and well described enough for a
  newcomer.

### Size

The size is the work for one person, tests and docs included, guessed when
the ticket is written and fixed during sprint planning.

| Label     | Work              | Example                                        |
| --------- | ----------------- | ---------------------------------------------- |
| `size: S` | up to a day       | a page section, one endpoint, a docs page      |
| `size: M` | two to three days | an endpoint with its page, an import           |
| `size: L` | about a week      | a feature across the database, the API and web |

An `L` is split if it can be: two `M` tickets merge sooner and are easier to
review. A ticket that turns out bigger gets its new size, and the rest goes
in a new ticket rather than a pull request that never ends.

### Priority

- `priority: high`: needed for the sprint goal, or other tickets wait for it.
  Done first.
- `priority: medium`: planned for the sprint.
- `priority: low`: done when there is time; it moves to the next sprint
  otherwise.

## Releases

At the end of each sprint, `dev` is merged into `main` and tagged with a
[semantic version](https://semver.org/) (`v0.3.0`, `v0.4.0`…, `v1.0.0` for
the defence). [CHANGELOG.md](./CHANGELOG.md) lists what each version brings:
add your change under "Unreleased" as you go.

## Working with AI assistants

[AGENTS.md](./AGENTS.md) gives AI assistants the context and rules of the
project. Keep it up to date when a rule, a command or the structure changes.
You stay responsible for every line you commit: read it, understand it and
test it. The README declares how the team uses AI.
