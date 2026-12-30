# Database schema

What is actually implemented in PostgreSQL today. The full target design, with every table and the reasons behind it, is in [data-model.md](./data-model.md). This page covers the sprint 2 slice: tournaments, teams, players, registrations, matches and results, with the derived bracket state (ticket #19), plus sign-in sessions (ticket #9). Sprint 3 adds predictions, scoring settings and the score audit log (ticket #56).

- Source of truth: `apps/api/prisma/schema.prisma`
- Migrations: `apps/api/prisma/migrations/`
- Every endpoint, with its body and who may call it: [api-reference.md](./api-reference.md) (Swagger UI and `openapi.json`)

## Diagram

```mermaid
erDiagram
  game ||--o{ tournament : "is played in"
  game ||--o{ game_stat : records
  user ||--o{ tournament : owns
  user ||--o{ session : "signs in with"
  tournament |o--o{ tournament : "duplicated from"
  tournament ||--o{ stage : has
  tournament ||--o{ registration : has
  stage ||--o{ match : contains
  match ||--o{ match_slot : has
  match |o--o{ match_slot : "feeds (winner or loser)"
  stage |o--o{ match_slot : "feeds (rank)"
  stage ||--o{ pool : "splits into"
  pool ||--o{ pool_member : lists
  registration ||--o{ pool_member : "placed in"
  pool |o--o{ match : hosts
  stage ||--o{ stage_standing : ranks
  pool |o--o{ stage_standing : ranks
  registration ||--o{ stage_standing : "ranked in"

  user |o--o{ player : "is linked to"
  player |o--o{ team : captains
  team ||--o{ team_member : has
  player ||--o{ team_member : "plays in"
  team |o--o{ registration : enters
  player |o--o{ registration : enters

  match ||--o{ match_result : "has versions"
  match_result |o--o| match_result : supersedes
  user |o--o{ match_result : reports
  match_result ||--o{ match_result_entrant : lists
  registration ||--o{ match_result_entrant : "reported in"
  match_result ||--o{ round : has
  round ||--o{ round_score : has
  round ||--o{ round_stat : has
  game_stat ||--o{ round_stat : "typed by"
  player |o--o{ round_stat : "about or picked in"

  match_slot ||--o| slot_assignment : "filled by"
  registration |o--o{ slot_assignment : "sits in"
  match ||--o| match_outcome : "decided by"
  match_result |o--o{ match_outcome : "used by"
  registration |o--o{ match_outcome : "winner or loser"

  source |o--o{ tournament : imports
  source |o--o{ team : imports
  source |o--o{ player : imports
  source |o--o{ registration : imports
  source |o--o{ match_result : imports

  user ||--o{ prediction : makes
  match ||--o{ prediction : "is predicted in"
  registration ||--o{ prediction : "is picked in"
  tournament ||--o| scoring_config : "scores with"
  user |o--o{ scoring_config : "last changed"

  question_template ||--o{ question : "is built from"
  tournament ||--o{ question : asks
  registration |o--o{ question : "is about"
  game_stat |o--o{ question : "is about"
  user |o--o{ question : cancelled
  question ||--o{ question_option : offers
  registration |o--o{ question_option : "stands for"
  question ||--o{ answer : "answered by"
  user ||--o{ answer : gives
  answer ||--o{ answer_choice : picks
  question_option ||--o{ answer_choice : "picked in"
  tournament ||--o{ score_audit_log : "logs changes of"
  match |o--o{ score_audit_log : concerns
  user |o--o{ score_audit_log : "acted in"

  game {
    uuid id PK
    text slug UK
    text name
    text description
    enum kind "esport, board_game, sport, other"
    text logo_url
    enum participant_kind
    int max_team_size
    bool draw_allowed
  }
  game_stat {
    uuid id PK
    uuid game_id FK
    text name
    enum type "number, choice, player"
    enum scope "round, team, player"
    text_array options
    int position
    bool hidden
  }
  source {
    uuid id PK
    enum kind "startgg, manual, csv, json"
    text name
    jsonb config "never secrets"
  }
  session {
    uuid id PK
    uuid user_id FK
    text token_hash UK "SHA-256 of the refresh token"
    timestamptz expires_at
    timestamptz revoked_at
  }
  user {
    uuid id PK
    text email UK
    text display_name
    enum role "admin, player, user: the profile in use"
    bool player_profile "enabled once a player is linked"
    bool admin_profile "enabled with the account password"
    bool is_synthetic
    text password_hash "argon2id, null if no sign-in"
  }
  tournament {
    uuid id PK
    uuid game_id FK
    uuid owner_user_id FK
    text slug UK
    enum lifecycle "draft, published, archived"
    timestamptz starts_at
    timestamptz ends_at
    enum visibility
    enum registration_mode
    enum origin "internal, imported"
    bool read_only
  }
  stage {
    uuid id PK
    uuid tournament_id FK
    int position "unique per tournament"
    enum format "single_elim, swiss, ..."
    enum prediction_mode
    jsonb params "best-of, tie-breaks"
  }
  team {
    uuid id PK
    text name
    uuid captain_player_id FK
  }
  player {
    uuid id PK
    uuid user_id FK "null if never signed up"
    text handle
  }
  team_member {
    uuid team_id PK
    uuid player_id PK
    date joined_on PK
    date left_on
    bool is_substitute
  }
  registration {
    uuid id PK
    uuid tournament_id FK
    uuid team_id FK "team or player, never both"
    uuid player_id FK
    int seed
    enum status
  }
  match {
    uuid id PK
    uuid stage_id FK
    enum bracket "winners, losers, grand_final"
    uuid pool_id FK
    int bracket_round
    int position
    int best_of
  }
  pool {
    uuid id PK
    uuid stage_id FK
    text name
    int position
  }
  pool_member {
    uuid pool_id PK
    uuid registration_id PK
    int position
    enum assigned_by "manual, auto"
  }
  stage_standing {
    uuid stage_id PK
    uuid registration_id PK
    uuid pool_id FK
    int rank
    int played
    int wins
    int draws
    int losses
    int rounds_won
    int rounds_lost
    int points
    int buchholz
    int best_placement
    enum tiebreak "buchholz, head_to_head, round_difference, rounds_won, best_placement, wins, seed"
  }
  match_slot {
    uuid id PK
    uuid match_id FK
    int position
    enum feeder_kind "seed, match_winner, match_loser, stage_rank, bye"
    int seed_number
    uuid feeder_match_id FK
    uuid feeder_stage_id FK
    uuid feeder_pool_id FK
    int feeder_rank
  }
  match_result {
    bigint id PK
    uuid match_id FK
    int version "unique per match"
    enum outcome_kind "played, forfeit, disqualification, void"
    int declared_winner_slot
    text reason "required from version 2"
    bigint supersedes_id FK
    timestamptz recorded_at
  }
  match_result_entrant {
    bigint match_result_id PK
    int slot_position PK
    uuid registration_id FK
  }
  round {
    uuid id PK
    bigint match_result_id FK
    int number
  }
  round_score {
    uuid round_id PK
    int slot_position PK
    int score
    int placement
  }
  round_stat {
    uuid id PK
    uuid round_id FK
    uuid stat_id FK
    int slot_position
    uuid player_id FK
    int number_value
    text choice_value
    uuid player_value_id FK
  }
  slot_assignment {
    uuid match_slot_id PK
    uuid registration_id FK
    enum state "open, assigned, bye"
    enum resolved_from
  }
  prediction {
    uuid id PK
    uuid user_id FK
    uuid match_id FK
    uuid picked_registration_id FK
    int score_slot_1
    int score_slot_2
    enum status "pending, correct, wrong, cancelled"
    int points
    timestamptz created_at
    timestamptz updated_at
    timestamptz resolved_at
  }
  question_template {
    uuid id PK
    text code UK
    text name
    enum kind "most_chosen, ranking, number_total"
    int picks
    jsonb requires
    int position UK
  }
  question {
    uuid id PK
    uuid tournament_id FK
    uuid template_id FK
    text prompt
    int points
    timestamptz locks_at "null: first match concerned"
    uuid registration_id FK
    uuid stat_id FK
    timestamptz created_at
    timestamptz voided_at
    text voided_reason
    uuid voided_by FK
  }
  question_option {
    uuid id PK
    uuid question_id FK
    int position
    text label
    uuid registration_id FK
    jsonb condition
  }
  answer {
    uuid id PK
    uuid question_id FK
    uuid user_id FK
    int version
    timestamptz submitted_at
  }
  answer_choice {
    uuid answer_id PK
    uuid option_id PK
  }
  scoring_config {
    uuid tournament_id PK
    int points_correct_pick
    int exact_score_bonus
    int round_increment
    timestamptz updated_at
    uuid updated_by FK
  }
  score_audit_log {
    bigint id PK
    uuid tournament_id FK
    uuid match_id FK
    uuid actor_user_id FK
    enum action "result_recorded, result_corrected, scoring_changed, schedule_changed, best_of_changed, round_generated, registration_accepted, registration_refused, participants_imported, results_imported"
    jsonb old_value
    jsonb new_value
    text reason
    timestamptz created_at
  }
  match_outcome {
    uuid match_id PK
    enum state "pending, decided, void, stale, conflict, skipped"
    bigint result_id FK
    uuid winner_registration_id FK
    uuid loser_registration_id FK
  }
```

## Kinds of tables

Every table is one of the kinds defined in [data-model.md, section 3](./data-model.md#3-raw-setup-derived-history).

| Kind     | Tables                                                                                                                                                                                                                 | Who writes                                                               |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Setup    | `game`, `game_stat`, `source`, `user`, `tournament`, `stage`, `team`, `player`, `team_member`, `match`, `match_slot`, `scoring_config`, `question_template` (written by the migrations), `question`, `question_option` | The API, on organizer actions                                            |
| Raw      | `registration`, `match_result`, `match_result_entrant`, `round`, `round_score`, `round_stat`, `prediction` (pick and exact score), `answer`, `answer_choice`                                                           | The API, on result entry, import or a user's prediction                  |
| Derived  | `slot_assignment`, `match_outcome`, and the outcome columns of `prediction` (`status`, `points`, `resolved_at`)                                                                                                        | The recalculation job only                                               |
| History  | `score_audit_log`                                                                                                                                                                                                      | The API, on each change that moves points; never edited                  |
| Sessions | `session`                                                                                                                                                                                                              | The API, on sign-in, refresh and sign-out (outside the data model kinds) |

A match slot says **where** its participant comes from (seed 3, winner of match 5). Who actually sits there is derived (`slot_assignment`), so correcting a result moves the bracket without touching the setup.

## Rules enforced by the database

These rules live in the migration, not only in the API code:

| Rule                                                                                                            | How                                                                                                                                                                                                             |
| --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A registration enters a team or a player, never both or neither                                                 | `CHECK` constraint `registration_one_participant`                                                                                                                                                               |
| Results are never edited: a correction is a new version                                                         | Triggers reject `UPDATE` and `DELETE` on `match_result`, `match_result_entrant`, `round`, `round_score`, `round_stat`. Only the demo reset deletes rows, in a transaction that sets `app.purge` (see Demo data) |
| Only a `choice` statistic has options, and a statistic has a name                                               | `CHECK` constraints `game_stat_options_match_type` and `game_stat_name_not_blank`                                                                                                                               |
| A round statistic value is about one team or one player at most, and holds exactly one value                    | `CHECK` constraints `round_stat_one_subject` and `round_stat_one_value`                                                                                                                                         |
| A statistic or a player that results use is never deleted                                                       | Foreign keys from `round_stat` with `ON DELETE RESTRICT` (the API hides the statistic instead)                                                                                                                  |
| Version 2 and later give a reason and point to the version they replace                                         | `CHECK` constraints on `match_result`                                                                                                                                                                           |
| Derived tables (`slot_assignment`, `match_outcome`, `stage_standing`) are only written by the recalculation job | Triggers reject any write unless the transaction ran `SET LOCAL app.recompute = 'on'`                                                                                                                           |
| Standings counters are never negative                                                                           | `CHECK` constraint `stage_standing_counts`                                                                                                                                                                      |
| One prediction per user and match                                                                               | Unique index on `prediction (user_id, match_id)`                                                                                                                                                                |
| An exact score has both sides, and no score or points is negative                                               | `CHECK` constraints on `prediction` and `scoring_config`                                                                                                                                                        |
| A prediction is inserted `pending`; its status, points and resolution date change only in the recalculation     | Trigger `guard_prediction_outcome`, same `app.recompute` setting as derived tables                                                                                                                              |
| The score audit log is never edited or deleted                                                                  | Trigger `reject_history_mutation` on `score_audit_log`; the same `app.purge` exception for the demo reset                                                                                                       |
| An answered question never changes, except to be cancelled                                                      | Trigger `guard_answered_question` on `question`                                                                                                                                                                 |
| Answers are never edited: a change is a new version                                                             | Trigger `reject_history_mutation` on `answer` and `answer_choice`, with the `app.purge` exception, and a unique index on `answer (question_id, user_id, version)`                                               |
| A question is worth 1 to 100 points, and a cancelled one gives its reason                                       | `CHECK` constraints on `question`                                                                                                                                                                               |

Writing derived rows from the job, with Prisma:

```ts
await prisma.$transaction(async (tx) => {
  await tx.$executeRaw`SELECT set_config('app.recompute', 'on', true)`;
  // write slot_assignment and match_outcome here
});
```

## Tournament status

The API shows a `status` of `draft`, `published`, `running` or `finished`, but only `lifecycle` is stored: `draft` is a draft, `published` is open for registration while it has no match, running once its bracket exists and until every match has a decided `match_outcome` (or `skipped`, for a grand final reset that is not needed), then finished, and `archived` is finished. `POST /tournaments/:id/publish` (admin) turns a draft into a public, published tournament; generating the bracket is what starts it (ticket #107). Only a tournament that has not started (a draft, or published with no bracket) can be edited, deleted or set up (tickets #21 and #107).

## Tournament details

`POST /tournaments` (admin) takes `name` and `game`, and optionally (ticket #113) `description`, `rulesText` (10,000 characters at most), `venueMode` (`online`, the default, `onsite` or `mixed`), `venue` (200 characters at most, required unless online, dropped when online), `participantKind` (`team` or `player`, the game's by default), `teamMinStarters`, `teamMaxStarters` and `teamMaxSubstitutes` (1, the minimum and 0 by default; the minimum may not exceed the maximum), `timezone` (an IANA zone, `Europe/Paris` by default, stored as the time zone database writes it) and `startsAt` and `endsAt` (the end may not be before the start). `PATCH /tournaments/:id` takes the same fields but the team sizes, which are changed with `PUT /tournaments/:id/registration`; `null` clears `description`, `rulesText`, `venue` and the dates, and `participantKind` cannot change once someone is registered. Each refusal is a 400 on its field. Every tournament answer carries these fields; `participantKind` is the game's for a tournament created before it existed.

## Duplicating a tournament

`POST /tournaments/:id/duplicate` (ticket #114, admin, owner only) creates a new draft for the next edition, with an optional `name` (3 to 80 characters, "Copie de <source>" by default, cut to 80) and its own slug. It copies the game, `description`, `rulesText`, the place, the time zone, the registration settings (`visibility`, `capacity`, `registrationMode`, team sizes), the participant kind and the `scoring_config`, and sets `duplicated_from_id`. It copies no dates, registrations, invitations, stages, matches, results, predictions, Pick'em questions or audit entries, and never changes the source. An admin who does not own the source gets a 403 (`Only the owner of this tournament can duplicate it`).

The stages need the teams, so they are not copied: `GET /tournaments/:id/bracket/plan` (admin) gives `{ source, plan }`, the settings of the tournament's own stages once its bracket exists, or else those of the tournament it was copied from (`source` is then `{ id, name }`). `plan` has the shape `POST /tournaments/:id/bracket` takes: `format`, `seeding`, `bestOf` (of the first round), and as the format needs `grandFinalReset`, `rounds`, `groups`, `points`, `lobbySize`, `placementPoints`, `cuts` and `finalStage` (`format`, `seeding`, `bestOf`, `perGroup`, `grandFinalReset`); null when there is no stage. Named templates (`is_template`) are not used yet.

## Bracket generation

`POST /tournaments/:id/bracket` (tickets #23, #75, #76 and #77) builds a single- or double-elimination bracket, the groups of a round robin or the first round of a Swiss stage, from the tournament's teams and starts the tournament, in one transaction. It takes `seeding` (`manual` or `auto`), and optionally `format` (`single_elim`, the default, `double_elim`, `round_robin` or `swiss`), `grandFinalReset` (double elimination, `true` by default), `bestOf` (1, 3 or 5 for every match, 1 by default), and for a round robin `groups` (1 by default), `groupDraw` (`snake`, the default, or `manual` with `groupTeams`, the team ids of each group) and `points` (`{ "win": 3, "draw": 1, "loss": 0 }` by default, kept in `stage.params`), and for a Swiss stage `rounds` (⌈log2(teams)⌉ by default, kept in `stage.params`):

1. Seeds go to `registration.seed`: the order set with `PUT /tournaments/:id/seeding` (manual), or a random draw (auto).
2. One `stage` (its `format`, and `params.grandFinalReset` for double elimination), one `match` per bracket match with its `bracket` (`winners`, `losers` or `grand_final`) and `best_of`, and two `match_slot` rows per match saying where each participant comes from: a seed, a bye, or the winner or loser of an earlier match.
3. For a round robin, one `pool` per group ("A", "B"...), its members in `pool_member` (seed inside the group, `assigned_by`), and each match points to its pool. A Swiss stage has one pool with every team; `POST /tournaments/:id/bracket/rounds` adds the matches of each next round once the current one is decided. An FFA stage (ticket #78) has one pool too, and its matches are lobbies of 2 to 16 slots: it takes `rounds` (3 by default, 20 at most), `lobbySize` (16 by default), `placementPoints` (points of the 1st, 2nd... place, never growing, `[10, 7, 5, 4, 3, 2, 1]` by default) and `cuts` (`{ "afterRound": 1, "keep": 8 }`), kept in `stage.params` with the number of lobbies planned in all (`lobbies`). Round 1 is made at once; `POST /tournaments/:id/bracket/rounds` makes the lobbies of the next round from the standings, after the cut.
4. The engine (`apps/api/src/engine`) computes layer 1 of the cascade, and the derived `slot_assignment` and `match_outcome` rows are written with `app.recompute` on. A team facing a bye is already through to the next round.
5. With `finalStage` (ticket #79, round robin or Swiss only), a second `stage` (position 2, "Phase finale") is planned at once: a single or double elimination bracket (`format`, `bestOf`, `grandFinalReset`) for the teams that go through. Its first-round slots are `stage_rank` feeders: `feeder_stage_id`, `feeder_pool_id` (the group) and `feeder_rank` ("first of group A"). With `seeding: "auto"`, the first `perGroup` (2 by default) of every group go through, the first of every group as the best seeds; with `seeding: "manual"`, `placements` lists `{ "group": "A", "rank": 1 }` in seed order. The first stage's `advance_count` is the number of teams that go through, and the final's matches are numbered after the first stage's.

The best seeds meet as late as possible (1 plays 8, 4 plays 5...), and byes go to the top seeds when the number of teams is not a power of two. How double elimination places the losers and plays the grand final is in [tournament-formats.md](./tournament-formats.md).

`GET /tournaments/:id/bracket` returns the rounds in play order, each with its `bracket` and `round`: the winners bracket, then the losers bracket, then the grand final. For a round robin, `stage.points` gives the points scale and `groups` lists each group with its `standings` (rank, team, played, wins, draws, losses, rounds won and lost, points, and the `tiebreak` that puts a team ahead of the next one on the same points) and its `rests` (who sits out each round); each match has its `group`. A Swiss stage has `stage.swissRounds` (rounds in all), one group whose standings add `buchholz`, and its `rests` are the byes. An FFA stage has `stage.ffa` (`rounds`, `lobbySize`, `points`, `cuts`), one group whose standings add `bestPlacement`, `rests` listing the teams a cut left out of each round, and each slot of a played lobby its `placement` and `points`. Other formats have `groups: []`. Each match has its `bestOf`, `winnerTo` and `loserTo` (the match its winner and its loser play next, `{ id, label }` or null), and each slot its `from` (`{ kind: "winner" | "loser", match }`, or `{ kind: "rank", stage, group, rank }` in a final stage, `group` being null after a Swiss stage; null for a seed or a bye).

It returns one stage: `?stage=2` asks for the second, and without it the stage being played (the first one not complete, or the last one). `stage.position` says which, and `stages` lists every stage with its `position`, `name`, `format` and `state`: `waiting` until the stage before it is complete, then `running`, then `complete` once every match is decided (every round paired too, for a Swiss stage). Each group gives the `qualifying` ranks that go on to the next stage. A result, a schedule change or a best-of change returns the stage of the match it changed.

## Match results

An FFA lobby takes `POST /matches/:id/placements` instead (ticket #78), admin only: `{ "placements": [2, 1, 3] }`, the place of each slot in slot order, each place from 1 to the number of slots once. A wrong place is reported next to its slot (`placements.1`). The placements are stored as one round (`round_score.placement`), with the entrants, as a new result version with a `reason` for a correction; the same transaction recomputes the standings and the predictions. `POST /matches/:id/result` refuses a lobby, and the placements route refuses a duel (409).

`POST /matches/:id/result` (ticket #24), admin only, takes `{ "scores": [3, 1], "winnerSlot": 1 }`, scores in slot order. In one transaction:

1. Checks that both teams are known, the match is not a bye nor a grand final reset that is not needed, the score is not a tie and the winner has the higher score. A best of 3 or 5 is entered as games won: the winner has 2 or 3. A round robin match can end in a draw: level scores with `"winnerSlot": null`.
2. Saves the raw result: a `match_result` version with `declared_winner_slot` and `reported_by`, the two teams in `match_result_entrant`, and its rounds with their `round_score` and `round_stat` rows (see below). Without `rounds`, the score is saved as one round.
3. Runs layer 1 again for the whole tournament and replaces its `slot_assignment` and `match_outcome` rows, so the winner fills the next match. For a round robin or a Swiss stage, layer 2 then replaces the `stage_standing` rows of each group (ranking and tiebreaks in [tournament-formats.md](./tournament-formats.md)).

**Rounds and statistics** (ticket #74): the body may add `rounds`, each with its `scores` and the game's `stats`:

```json
{
  "scores": [2, 1],
  "winnerSlot": 1,
  "rounds": [
    {
      "scores": [13, 9],
      "stats": [
        { "statId": "<map>", "value": "Ascent" },
        { "statId": "<rounds won>", "slot": 1, "value": 13 },
        { "statId": "<kills>", "playerId": "<player>", "value": 21 },
        { "statId": "<mvp>", "value": "<player>" }
      ]
    },
    { "scores": [7, 13] },
    { "scores": [13, 11] }
  ]
}
```

A best of 1 has one round, with the match score. A best-of has at most `bestOf` rounds, none tied and none after the match was decided, and the rounds won must equal `scores`. Every statistic is optional; a value must belong to the tournament's game, give a `slot` for a team statistic and a `playerId` (a member of one of the teams) for a player statistic, and fit its type: a whole number, one of the options, or a player of the match. A hidden statistic is refused, unless the previous version of the match recorded it. An error names its field, `rounds.0.scores` or `rounds.0.stats.<statId>[.<slot or playerId>]`, so the form shows it next to the input. The audit entry adds the round scores and the number of values. The bracket, standings and predictions read the rounds as before: one round gives its points, several give the rounds won.

`GET /matches/:id/result`, admin only, gives what the form needs: the match's `bestOf`, its `game`, the statistics to ask (visible ones, plus hidden ones the current result uses), each team with its `players` (current members, plus former members the current result names), and the current `result` round by round, in the shape the form sends, to start a correction from.

**Corrections** (ticket #27) use the same endpoint with a `reason`, required once the match has a result. The new row is version n+1, with `supersedes_id` pointing to the previous one, which stays: these tables are append-only.

When a correction changes who plays a later match that already has a result, that result names teams that no longer play it. Its `match_outcome` becomes `stale` (section 6.4 of the data model): nobody goes through and the tournament is not finished until an admin corrects that match too. `GET /tournaments/:id/bracket` gives each match its `state`, `hasResult`, `scheduledAt` and `predictionLock`: why it takes no prediction (`bye`, `teams-unknown`, `started` or `played`), null while it is open.

A PostgreSQL advisory lock on the tournament serializes these writes: two results entered at the same time for one match give one `201`, and one `400` asking for a reason, since the match then has a result.

Layer 1 runs inside the request for now, because the bracket is small and nothing else depends on it yet. It moves to the recompute job (section 7 of the data model) with the outbox tables. When the final has a result, every match is decided and the tournament status becomes `finished`.

## Games and statistics

Ticket #74, admin only:

| Endpoint                          | Does                                                                                                                                                                                                                                                                                                  |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /games`                      | Every game, by name, with `kind`, `tournaments` (how many) and `stats` (how many).                                                                                                                                                                                                                    |
| `POST /games`                     | `{ "name", "kind", "description"?, "logoUrl"? }`. `kind` is `esport`, `board_game`, `sport` or `other`. The slug comes from the name: a second game with the same name, whatever its case or accents, is refused (400 on `name`). The logo is a link (`https://…`): there is no file upload yet.      |
| `GET /games/:id`                  | The game with its `stats` in form order, each with `inUse` (results record it).                                                                                                                                                                                                                       |
| `PATCH /games/:id`                | Any of the fields; `null` or an empty string removes the description or the logo. Renaming moves the slug, so a tournament created with the new name finds the game.                                                                                                                                  |
| `DELETE /games/:id`               | Only a game without tournaments (409 otherwise), with its statistics.                                                                                                                                                                                                                                 |
| `POST /games/:id/stats`           | `{ "name", "type", "scope", "options"? }`: `type` is `number`, `choice` (one of `options`, a list set by the admin: maps, characters) or `player` (MVP); `scope` is `round`, `team` or `player`. Options are trimmed, blank ones dropped, and required for a choice only. Names are unique in a game. |
| `PATCH /games/:id/stats/:statId`  | Name, options, `hidden`, and type or scope while no result uses the statistic (400 otherwise).                                                                                                                                                                                                        |
| `DELETE /games/:id/stats/:statId` | Only a statistic no result uses (409 otherwise): one in use is hidden instead, so past results keep their meaning.                                                                                                                                                                                    |

A tournament still names its game by text (`POST /tournaments` with `game`): an unknown name creates the game, a known one, whatever its case or accents, reuses it. Deleting a player named in a statistic is refused (409).

## Sign-in sessions

Signing in sets two httpOnly cookies. The **access token** is a signed JWT valid 15 minutes, checked without a database read. The **refresh token** is random, valid 7 days, and only its SHA-256 hash is stored in `session`, so a database leak does not expose usable tokens.

- `POST /auth/refresh` replaces the refresh token: the old one stops working at once.
- `POST /auth/logout` sets `revoked_at`, so the session cannot be refreshed any more.
- Passwords are stored as argon2id hashes in `user.password_hash`, never in clear.
- `PATCH /auth/me` changes the signed-in user's `displayName` (trimmed, 2 to 32 characters).
- `PATCH /auth/me/profile` with `{ profile: "spectator" | "player" | "admin", password? }` moves the account between its profiles and answers the user; the access cookie is reissued for the new profile. The spectator profile is always available; the player profile only once a player is linked to the account (403 otherwise); the admin profile the first time with the account password (400 on `password`), then without it. Switching profiles never disables one.
- `GET /users` stays a read-only list for administrators: no one changes another account's profiles.
- `PUT /auth/me/password` takes `currentPassword` and `newPassword` (8 to 128 characters) and answers 204. A wrong current password is a 400 on `currentPassword`, so a session left open cannot take the account over. Every other session of the user is revoked; the one that made the change stays.

## Tournament registration

A team or a solo player asks to join a tournament, and the admin decides how many places there are and who may enter (ticket #107). The participant kind comes from the game: `team` or `player`.

| Route                                                               | What it does                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /tournaments/:id/registration`                                 | Public. The rules (`capacity`, `visibility`, `registrationMode`, roster limits), the counts, `open`, and `closedReason` (`not_published`, `started`, `archived`).                                                                                                                                                             |
| `PUT /tournaments/:id/registration`                                 | Admin, before the start: `capacity` (null for no limit), `visibility` (`public`, `invite_only`), `registrationMode` (`open`, `approval`), `teamMinStarters`, `teamMaxStarters`, `teamMaxSubstitutes`. Fewer places than taken is a 400 on `capacity`; more places move the waiting list up.                                   |
| `GET /tournaments/:id/registration/me`                              | The signed-in user: the teams they lead with their starters and substitutes and where each stands, or their solo entry.                                                                                                                                                                                                       |
| `POST /tournaments/:id/registrations`                               | `{ "teamId"?, "inviteToken"? }`. The captain registers a team (a player registers alone in a solo tournament, without `teamId`). The roster must fit: starters between `teamMinStarters` and `teamMaxStarters`, substitutes up to `teamMaxSubstitutes`, else a 400 on `teamId`. Not the captain 403, closed 409, a draft 404. |
| `DELETE /tournaments/:id/registrations/:registrationId`             | The captain (or the solo player) withdraws, while registration is open. The first waiting entry takes the place.                                                                                                                                                                                                              |
| `GET /tournaments/:id/registrations`                                | Admin: every entry with its status and participant.                                                                                                                                                                                                                                                                           |
| `PATCH /tournaments/:id/registrations/:registrationId`              | Admin: `{ "decision": "accepted" \| "refused", "reason"? }` on a pending entry, once.                                                                                                                                                                                                                                         |
| `GET/POST /tournaments/:id/invites`, `DELETE .../invites/:inviteId` | Admin: list, make (`{ teamId }`, `{ playerId }` or `{}` for a link) and revoke invitations. A spent one cannot be revoked.                                                                                                                                                                                                    |

**Statuses.** A request becomes `pending` when the mode is `approval`; otherwise `registered` while there is room and `waitlisted` when the places are full. The admin accepting a pending entry makes it `registered`, or `waitlisted` when full; refusing makes it `refused`, and a refused entry cannot register again. A withdrawal sets `withdrawn` and moves the first waitlisted entry (by `created_at`) up; so does a removal by the admin or more places. A team the admin adds by hand also counts in the places. Pending, waitlisted and refused entries never enter the bracket.

**Invite-only.** A team or player registers only with an open invitation: made for them, or a link they bring (`inviteToken`), which is spent by the registration.

**Closing.** Registration is open from the publication until the first stage starts: when the bracket is generated, or when `starts_at` has passed on the server clock, never the client's. After that, requests, withdrawals and answers are refused (409).

**Audit.** Each answer adds a `score_audit_log` entry, `registration_accepted` or `registration_refused`, with the admin, the old and new status, the participant and the reason. Registration changes run under the tournament's advisory lock, the same one as results and the bracket.

`GET /me/player` also lists the `invitations` that wait for the player or a team they lead.

## Participant import

An admin who owns a tournament loads its teams and players from a CSV or JSON file (ticket #116): `POST /tournaments/:id/import/participants/preview` checks the file and writes nothing, `POST /tournaments/:id/import/participants` checks it again under the tournament's lock and writes everything in one transaction, or nothing (422 with the problems). A non-owner gets 403, a tournament that has started 409. Teams and players are found by name or handle; one with an account is never imported, and an imported registration is `registered` with its seed and custom fields. The import adds a `source` row and one `score_audit_log` entry, `participants_imported`. The format, the checks and the rules are in [import-participants.md](./import-participants.md).

## Results import

An admin who owns a tournament loads match results from a CSV or JSON file (ticket #117): `POST /tournaments/:id/import/results/preview` runs the whole import and rolls it back, answering each change and every problem; `POST /tournaments/:id/import/results` runs it for real, in one transaction under the tournament's lock. Each line goes through the code behind `POST /matches/:id/result` (the checks, the raw write, the audit entry, the recomputation), so a match that waits for an earlier one is tried again after the others, and a match that has a result needs a `reason` and becomes a new version. A non-owner gets 403, a tournament with no bracket 409, a file with a problem 422 (nothing is kept). The import adds one `score_audit_log` entry, `results_imported`. The format, the checks and the rules are in [import-results.md](./import-results.md).

## Team roster

A player creates a team and its captain manages the roster (ticket #106). Everything is under `/me` and open to any signed-in user; the server reads the player profile from the database, then checks that the user is a member (to read) or the captain (to change). A user without a player profile gets 403, a player who is not the captain gets 403, an unknown team 404.

| Route                                     | What it does                                                                                                                                                                                                             |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /me/teams`                          | `{ "name", "tag"? }` creates the team, with the player as captain and first member. 409 when the player already belongs to a team.                                                                                       |
| `GET /me/teams/:id`                       | The team for one of its members: members (`isSubstitute`, `role`), `captainPlayerId`, `isCaptain`. The captain also gets the pending `requests` and the open `invites` (with their `token`); the others get empty lists. |
| `PATCH /me/teams/:id/members/:playerId`   | Captain: `{ "isSubstitute"?, "role"? }` marks a starter or a substitute.                                                                                                                                                 |
| `DELETE /me/teams/:id/members/:playerId`  | Captain: removes a member. The captain cannot be removed (409).                                                                                                                                                          |
| `POST /me/teams/:id/leave`                | A member leaves (204). A captain with other members must hand over first (409); the last member can leave.                                                                                                               |
| `POST /me/teams/:id/captain`              | Captain: `{ "playerId" }` hands over to a current member.                                                                                                                                                                |
| `POST /me/teams/:id/invites`              | Captain: `{ "expiresInDays"? }` (1 to 30, 7 by default) makes a link. `DELETE /me/teams/:id/invites/:inviteId` revokes it.                                                                                               |
| `GET /team-invites/:token`                | The team behind a link, for the confirmation page. 404 for an unknown link, 410 when it expired or was revoked.                                                                                                          |
| `POST /team-invites/:token/accept`        | The player joins. 409 when they already belong to a team.                                                                                                                                                                |
| `GET /me/team-search?search=`             | Teams by name or tag (2 characters at least, 20 at most).                                                                                                                                                                |
| `POST /me/join-requests`                  | `{ "teamId" }` asks to join (204). 409 for a second pending request or a player already in a team. `DELETE /me/join-requests/:id` takes a pending one back.                                                              |
| `PATCH /me/teams/:id/requests/:requestId` | Captain: `{ "decision": "accepted" \| "refused" }`. Accepting adds the player to the roster.                                                                                                                             |

`GET /me/player` also lists the player's `requests` (pending, accepted, refused) with the captain's answer. A member who leaves or is removed keeps their `team_member` row with `left_on`, so past registrations show the right roster. Roster changes run one at a time (an advisory lock), since each rule reads before it writes. The admin routes under `/teams` list, edit, delete and manage the roster; deleting a team also removes its links and requests.

Since ticket #108, admins no longer create players or teams: `POST /players` and `POST /teams` are removed (404). A player creates their profile with `POST /me/player` and their team with `POST /me/teams`; an import creates the participants of an offline tournament. Under `/players` and `/teams`, an admin can still list, edit, delete, and add or remove team members. On the web, the admin players and teams pages show no creation button and explain where players and teams come from.

## Player space

A spectator becomes a player from their own account (ticket #105). Both routes are open to any signed-in user, and the server reads the player profile from the database, not from the role in the token.

| Route             | What it does                                                                                                                                                                                                                                                                                                                                            |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /me/player`  | `{ player, teams, registrations }`. A spectator gets `player: null` and empty lists (200, not an error). `teams` are the current memberships with `isCaptain` and `isSubstitute`; `registrations` are the entries of the player and of their current teams, each with its `status`, its tournament and the `team` (null when the player entered alone). |
| `POST /me/player` | `{ "handle" }` (trimmed, 2 to 32 characters) creates the profile linked to the account and answers like `GET`. A `user` becomes a `player`; an admin keeps `admin`. A handle already used by any player, whatever its case, is a 400 on `handle`; a second profile on the same account is a 409.                                                        |

The check and the insert run under one advisory lock, so two requests cannot take the same handle. The role is in the access token: the web app renews the session right after (`POST /auth/refresh`), and the old token is valid 15 minutes at most. Team requests and invitations come with ticket #106.

## Predictions and scoring

Ticket #56 stores what sprint 3 needs; the endpoints come with #49 to #52.

Endpoints of ticket #49, for any signed-in user whatever their role (anonymous visitors get `401`):

| Endpoint                                          | Does                                                                                                                                  |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /predictions` `{ matchId, teamId, score? }` | Predicts the winner of a match, with an optional exact score in slot order. `409` if the user already predicted it.                   |
| `PATCH /predictions/:id` `{ teamId?, score? }`    | Changes one's own prediction; `score: null` removes the exact score. Someone else's prediction answers `404`, as if it did not exist. |
| `GET /me/predictions?tournament=`                 | One's own predictions in bracket order, optionally for one tournament (id or slug), each with `locked`.                               |

A match takes predictions while both its teams are known, it is not a bye, it has no result and its `scheduled_at` has not passed, by the server clock only. Otherwise the answer is `409` with `code: "prediction_locked"` and a `reason`: `started`, `played`, `teams-unknown` or `bye`. An exact score must name a winner, and that winner must be the picked team.

An admin does not predict on a tournament they own (ticket #108): `POST /predictions` and `PATCH /predictions/:id` answer `403` with `An admin cannot predict on a tournament they run` when the tournament's owner is that admin, including changing a prediction made earlier. Admins still predict on tournaments run by another admin. On the web, the owning admin sees the match states but no predict or edit button, and a French sentence explains why.

Scoring and resolution, ticket #50:

| Endpoint                                                                                | Does                                                                                                                                                         |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /tournaments/:id/scoring`                                                          | The points of the tournament, with `isDefault` while no admin set them. Public, with the same visibility as the tournament.                                  |
| `PUT /tournaments/:id/scoring` `{ pointsCorrectPick, exactScoreBonus, roundIncrement }` | Admin only, whole numbers from 0 to 100. Logs a `scoring_changed` entry with the old and new values, then scores every prediction again with the new points. |

The recalculation that runs after a result resolves the predictions in the same transaction as the bracket advance: the result, the bracket and the points are saved together or not at all. For each prediction (`apps/api/src/engine/predictions.ts`):

- the match is decided and the picked team won: `correct`, worth the points of its round, plus the bonus when the exact score was right too;
- the match is decided and the picked team lost: `wrong`, 0 points;
- a correction moved the picked team out of the match: `cancelled`, 0 points;
- otherwise (no result, stale or in conflict): `pending`.

Only predictions whose status or points change are written, so a run that changes nothing writes nothing.

Corrections, ticket #51:

- Only an admin enters or corrects a result (`POST /matches/:id/result`, with a `reason` for a correction). The same transaction recomputes the bracket, the predictions and their points; the ranking is the sum of `prediction.points`.
- Each result entered or corrected adds a `score_audit_log` entry: `result_recorded` or `result_corrected`, the admin, the time, the reason, and the old and new values (`version`, `scores`, `winnerSlot`, team names), copied so the entry stays readable later.
- `BracketRecomputeService.rebuild` forgets every derived value of a tournament (bracket state, prediction outcomes) and computes it again from the setup and raw results only (data model 6.6). The tests check that a chain of results, corrections and scoring changes ends in the same state as this rebuild, and that it repairs damaged derived data.

Leaderboard and live updates, ticket #52 (public, with the same visibility as the tournament):

| Endpoint                                              | Does                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /tournaments/:id/leaderboard?page=1&pageSize=20` | Everyone who predicted, with `rank`, `user` (id and display name only), `points`, `correctPicks` and `predictions` (cancelled predictions left out of that count). Ranked by points, then correct picks, then the earliest first prediction; the user id ends any tie, so the order is stable. `total` for paging, `me` for the signed-in user's own row, and the `version`.                                          |
| `GET /leaderboard?page=1&pageSize=20`                 | The overall ranking (#87): the same entries, ranking and `me` (with cancelled predictions left out of `predictions`), summed over every tournament that is not a draft. No `version`: it has no live events.                                                                                                                                                                                                          |
| `PUT /tournaments/:id/bracket/best-of`                | Admin only. Sets the best-of (`1`, `3` or `5`) of every match of a round: `{ "bracket": "losers", "round": 2, "bestOf": 3 }`, in the first stage unless `stage` gives another position. Refused once a match of the round has a result (409); an unknown round gives a 404. Each change is logged (`best_of_changed`) and sends a `bracket` event.                                                                    |
| `PUT /matches/:id/schedule`                           | Admin only. Sets the start of a match (`scheduledAt`, ISO 8601 with a time zone, stored in UTC) or clears it (`null`). Predictions lock at that time. A bye or a played match is refused (409); a time already passed can no longer change, nor be cleared (409), so locked predictions never reopen; a new time must be in the future (400). Each change is logged (`schedule_changed`) and sends a `bracket` event. |
| `GET /tournaments/:id/events`                         | Server-sent events. `sync` first, then `match-result` (with `matchId`), `bracket` and `leaderboard` right after each result or correction is committed, and `leaderboard` after a scoring change. A comment every 25 s keeps the connection open. While the server stops, open streams end and new ones get a 503: the client opens another later, and the version in `sync` tells it whether to read again.          |

The version of a tournament is the id of its latest `score_audit_log` entry, so it is stored and survives a restart. Every event carries it as its id. A client that reconnects sends the last id it received (`Last-Event-ID`, which `EventSource` does by itself); the `sync` event then says `missed: true` when changes happened meanwhile, and the client refetches. The events only say what changed: clients fetch the data with the usual endpoints. They are published in the API process: running several API instances would need a shared channel (PostgreSQL `LISTEN/NOTIFY`, for example).

- `prediction`: a user's pick for a match, one per user and match, with an optional exact score (slot 1, slot 2). The pick is a registration, not a slot, so a correction that changes who plays the match is visible. The user edits it until the match locks; `status`, `points` and `resolved_at` are the outcome, set by the recalculation.
- `scoring_config`: the points of a tournament. A correct pick in round r is worth `points_correct_pick + (r - 1) * round_increment`, plus `exact_score_bonus` for the exact score. Without a row, the defaults apply: 3, 2 and 1. It is removed with a deleted draft.
- `score_audit_log`: who did what that moves points, when, with the old and new values as JSON snapshots and the reason of a correction.

## Pick'em questions

Ticket #145, module `apps/api/src/questions`; the rules are pure functions in `apps/api/src/engine/questions.ts`. Resolution and points earned come with ticket #146: until then an answer is worth nothing yet, and the ranking ignores it.

The rows of `question_template` are written by the migrations. `requires` says what a tournament must have for the question to be resolvable:

| Template             | Question                                    | Options                                                                  | Requires                                                                                   |
| -------------------- | ------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| `tournament_winner`  | Who wins                                    | The participants                                                         | `singleRanking`: one final order (not several groups with nothing after them)              |
| `finalists`          | The two finalists (2 picks)                 | The participants                                                         | `finalMatch`: the last stage is a bracket of more than 2                                   |
| `final_place`        | The place of one participant                | The places, those a bracket does not separate together ("3e à 4e place") | `singleRanking`                                                                            |
| `last_round_matches` | How many matches go to their last round     | Counts, or ranges past 6                                                 | `bestOf`: matches in a best of 3 or more                                                   |
| `most_chosen_stat`   | The most frequent value of a game statistic | The values of the statistic                                              | `choiceStat`: a visible `choice` statistic, in duels, on a tournament that is not imported |

Every template needs the bracket: participants and matches are fixed from then on. The options are fixed when the question is created.

**Lock.** A question takes answers until `locks_at`, or until the first match concerned starts or has a result, whichever comes first, by the server clock. The matches concerned are all of them, those of the participant for `final_place`, or those in a best of 3 or more for `last_round_matches`. An admin can lock a question earlier, never later: nobody answers knowing part of the results. The lock follows the schedule when it changes.

**Changes.** The points and the lock change, and the question can be deleted, until someone answers; a trigger refuses it afterwards. Then it can only be cancelled (`voided_at`, with a reason shown to everyone). A change locks the question's row, so it cannot cross an answer.

**Answers** are append-only: changing one adds a version, and the highest counts. An admin does not answer on a tournament they own (#108).

| Endpoint                                  | Access    | Does                                                                            |
| ----------------------------------------- | --------- | ------------------------------------------------------------------------------- |
| `GET /tournaments/:id/questions`          | public    | The questions with their options and lock                                       |
| `GET /tournaments/:id/question-templates` | admin     | The templates the tournament can resolve and not started yet                    |
| `POST /tournaments/:id/questions`         | admin     | `{ template, participantId?, statId?, points, locksAt? }`, points from 1 to 100 |
| `PATCH /questions/:id`                    | admin     | `{ points?, locksAt? }`; 409 once answered                                      |
| `DELETE /questions/:id`                   | admin     | 409 once answered                                                               |
| `POST /questions/:id/cancel`              | admin     | `{ reason }`                                                                    |
| `PUT /questions/:id/answer`               | signed in | `{ optionIds }`; 409 with `code: question_locked` and a `reason` once locked    |
| `GET /me/answers?tournament=`             | signed in | The user's current answers, with their questions                                |

## Demo data

`npm run db:seed -w apps/api` replaces the demo in the database in `DATABASE_URL` (ticket #88). Everything is fictitious: invented games, animal teams, pseudonyms and `.test` addresses. Teams and players are written directly, as an import does; the rest goes through the API services (`apps/api/src/seed/demo.ts`), so it follows the same rules as the admin screens; only the match times are written directly, since the schedule service refuses a time already passed.

| Tournament                            | Game            | Format                                                                            | State                                                                                                                  |
| ------------------------------------- | --------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `/tournaments/coupe-de-demonstration` | Arène Turbo     | Single elimination, 8 teams                                                       | First round predicted, 2 matches played                                                                                |
| `/tournaments/ligue-des-glaces`       | Givre et Gloire | Round robin (2 groups of 4), then double elimination for the 2 best of each group | Groups over, first round of the final played with statistics, the first losers match **live** (started 20 minutes ago) |
| `/tournaments/open-suisse-turbo`      | Arène Turbo     | Swiss, 3 rounds                                                                   | Round 1 played, round 2 half played                                                                                    |
| `/tournaments/chute-libre-saison-1`   | Chute Libre     | FFA, lobbies of 6, 3 rounds, the 6 best kept after round 2                        | Round 1 played, round 2 half played                                                                                    |

12 synthetic users (`is_synthetic`, no password) predict every match once its teams are known, so the predictions are resolved on played matches and pending on the others, and the leaderboards are filled. Open matches start every 45 minutes from the run; each tournament starts at its first match.

Two accounts sign in, both synthetic with a `.test` address:

| Account                       | Role                                                          | Password              |
| ----------------------------- | ------------------------------------------------------------- | --------------------- |
| `admin@demo.oracup.test`      | admin                                                         | `DEMO_ADMIN_PASSWORD` |
| `spectateur@demo.oracup.test` | user, with predictions on every tournament ("Mes pronostics") | `DEMO_USER_PASSWORD`  |

Outside production, an unset password takes the local default given in the README. With `NODE_ENV=production` the variables are required: an account without one is not created, and the seed says so without printing any password.

**Starting over.** Each run first removes the tournaments of the demo organizer (`organisateur@demo.oracup.test`) with everything they hold, then creates them again: the same slugs, no duplicates. Games, teams, players and accounts are found by name and kept. Results and the audit log are append-only, so the removal runs in one transaction that sets `app.purge`: the triggers then accept a `DELETE` (never an `UPDATE`), and nothing else in the API sets it (migration `20261209100000_allow_demo_purge`, `apps/api/src/seed/demo-purge.ts`). Tournaments of other owners are never touched.

With Docker, after `docker compose up`: `docker compose --profile demo run --rm seed`.

## Not implemented yet

Left out of the sprint 2 slice, to be added with the tickets that need them:

- Tables: `season`, `station`, `source_import`, `source_record`, `dispute`, `bracket_pick`, the resolution of the Pick'em questions (`question_resolution`, `answer_score`, `manual_resolution`, ticket #146), leaderboards (sprint 3 computes the ranking from `prediction.points`) and recalculation history (`outbox_event`, `recompute_run`).
- Columns pointing to those tables: `tournament.season_id`, `match.station_id`, `match_slot.feeder_pool_id`, `registration.source_record_id`, `match_result.source_record_id`, `match_result.dispute_id`.
- A separate database role for the API (section 6.7 of the data model). The triggers already block writes to derived tables.

## Changing the schema

1. Edit `apps/api/prisma/schema.prisma`.
2. With the database running (`docker compose up -d db`):
   ```bash
   npm run db:migrate -w apps/api -- --name <what_changed>
   ```
   This writes a new folder in `prisma/migrations/`, applies it locally and regenerates the client.
3. For a rule Prisma cannot express (trigger, `CHECK`), use `-- --create-only`, edit the generated SQL, then run `npm run db:migrate -w apps/api`.
4. Commit the schema and the migration folder together, and update this page.

`docker compose up` applies pending migrations automatically through the `migrate` service, before the API starts.
