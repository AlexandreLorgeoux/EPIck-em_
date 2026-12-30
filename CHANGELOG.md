# Changelog

Every notable change to EPIck'em is listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/). A version is tagged at the end of
each sprint.

## [Unreleased]

### Added

- Contributing guide, code of conduct, changelog, issue and pull request
  templates.
- Size (`S`, `M`, `L`) and priority (`high`, `medium`, `low`) labels on every
  ticket, explained in the contributing guide (#111).
- Git hooks: Prettier and the linters run on staged files, and commitlint
  rejects commit messages that break the convention.
- `AGENTS.md` with the project context for AI assistants, and the AI
  declaration in the README.
- Player space: a signed-in user creates a player profile (`POST /me/player`)
  and sees their teams and tournament registrations on "Mon espace joueur".
- Team management: a player creates a team and becomes its captain, who makes
  and revokes invitation links, answers join requests, marks starters and
  substitutes, hands over the captain role and removes members; a member can
  leave, and past members are kept with `left_on` (#106).
- Tournament registration: the admin publishes a tournament and sets its places,
  access, validation and team size; captains and solo players register, with a
  waiting list that moves up on a withdrawal, an approval step with an audit
  entry for each answer, invitations for invite-only tournaments, and a close
  when the bracket is generated or the start date has passed (#107).
- Import of teams and players from a CSV or JSON file: the owner previews the
  file, with every problem on its line, then confirms; one problem blocks the
  whole file, and the import goes to the audit log (#116).
- Import of match results from a CSV or JSON file: each line is entered the way
  a manual result is, in one transaction, so the bracket, the predictions and
  the standings follow; a result that exists needs a reason and becomes a new
  version, and one problem anywhere keeps the whole file out (#117).
- Admin limits (#108): admins no longer create players or teams from the
  administration; players create them from their player space, and imports
  handle offline participants. An admin can no longer predict, or change a
  prediction, on a tournament they own; they still can on another admin's
  tournament. The rule is checked on the server, and the web hides the buttons
  with a French explanation.
- One account, three profiles: spectator from sign-up, player once a player is
  linked, admin enabled with the account password; the account menu and the
  profile page move between them, and admin-only actions are refused on the
  other profiles (#112).
- Tournament creation v2: the admin sets the location (online, on site or
  mixed, with its address), the rules, solo or team with the roster sizes,
  and the time zone in which the dates are typed; the public page shows them
  (#113).
- Tournament admin: one bar links the setup sections and the results, a
  "Prochaine étape" block gives the status and the next action, and removing a
  team or deleting a tournament not yet started asks first and says what it
  changes (#115).
- Live dashboard (`/live`): every running tournament at once, with its live
  matches, last results, standings and top predictors, updated by the live
  events and ready to project full screen (#120).
- Tournament duplication: the owner copies a tournament into a new draft with
  its settings and points, under a name they choose; the copy's bracket form
  starts from the source's stages, and nothing of what happened in the source
  is copied (#114).
- API reference: Swagger UI at `/docs` and the OpenAPI document at
  `/docs-json`, with each route's tag and who may call it, and examples for
  the Sprint 5 bodies; a copy is kept in `docs/openapi.json` (#22).
- Intro film: 20 seconds that present Oracup over the home page on the first
  visit, with sound where the browser allows it, skippable at any time, and
  a "Revoir le film" button to see it again (#135).
- Prediction animations: a saved prediction, a right pick, an exact score and
  a place gained in the ranking are animated, and "Pendant ton absence" sums
  up on the home page the results missed since the last visit (#137).
- Pick'em questions: an admin asks them from five templates (winner,
  finalists, final place of a participant, matches decided in their last
  round, most frequent choice of a game statistic), only those the tournament
  can resolve, with their points and lock; signed-in users answer until the
  lock on the new "Pick'em" tab and find their answers in "Mes pronostics"
  (#145).

### Changed

- Web palette: neutral surfaces and text are warm paper and stone tones, and
  the brand green is kept for actions and states, so the interface no longer
  reads as all green; a unit test checks the contrast pairs of the charter.
- Public tournament list: filters by status and game, reflected in the URL for
  sharing; tournaments without a start date show "date à annoncer" (#119).
- The tournament leaderboard says the signed-in user's place in words when it
  is outside the visible rows, in addition to marking their row in the table
  footer (#109).

### Fixed

- The sidebar stays in place while the page scrolls, and scrolls on its own
  only when its content overflows.
- The login form moves focus to the first invalid field, and the shared field
  wrapper keeps its label, hint and error linked for screen readers (#118).
- The schedule of a tournament shows on its setup page as soon as the bracket is
  generated, without reloading the page.
- Cancelled predictions no longer count in the "Bons pronostics" total of the
  tournament and overall leaderboards (#109).

## [0.3.0] - 2026-11-30

First tagged version: sprints 1 to 3.

### Added

- Monorepo with npm workspaces: Next.js web app and NestJS API, Docker images
  and a Docker Compose stack (PostgreSQL, Adminer, migrations, API, web).
- Continuous integration on every pull request: lint, type check, unit tests,
  end-to-end tests on a real database, build.
- Benchmarks and ADRs for the global, web and mobile stacks, the graphic
  charter, the data model and the start.gg fields study.
- Database schema and migrations with Prisma; raw results are the only source
  of truth and derived data can be rebuilt.
- Accounts: sign-up, sign-in with cookie sessions, roles (admin, player,
  user), first admin created at startup, per-field validation errors.
- Web access rules by role, sign-in page and access denied page.
- Teams, players and tournaments, with status and public slugs.
- Single-elimination engine: seeding, bracket generation, result entry and
  corrections with a reason, stale results detected after a correction.
- Admin screens for tournaments, teams, players, seeding, brackets, results,
  scoring and match start times.
- Public tournament pages: bracket and accessible per-round table views,
  refreshed after each result, times shown in the tournament's time zone.
- Oracup design system: tokens, fonts and restyled screens.
- Predictions: winner and exact score, locked by the server clock, scored per
  round with configurable points.
- Audit log of results, corrections, scoring and schedule changes, and a full
  rebuild of a tournament from raw data.
- Live leaderboard and live updates of matches and predictions with
  server-sent events, announced to screen readers.
- Toasts after each action and an accessible dialog component.
- Fictitious demo data.

### Security

- Next.js upgraded to 16.4.6.

[Unreleased]: https://github.com/AlexandreLorgeoux/EPIck-em_/compare/v0.3.0...HEAD
[0.3.0]: https://github.com/AlexandreLorgeoux/EPIck-em_/releases/tag/v0.3.0
