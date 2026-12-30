# Importing a tournament from start.gg

Ticket #143. An admin finds a public start.gg tournament and imports one of
its events into Oracup, where people follow it and predict on it like on any
other. Public data only, read-only, with a link to the source: no start.gg logo
or colours, the source is named as text.

## Using it

1. Admin, Tournois, "Importer de start.gg".
2. Paste a start.gg link (tournament or event) or type part of a name.
3. Each event shows its game, its entrants and its phases. "Importer" builds
   the tournament and opens its admin page.

## Setup

The server needs a start.gg API token in `STARTGG_API_TOKEN` (see
`.env.example`, and [startgg-api-fields.md](./startgg-api-fields.md) for how it
is made). The token stays on the server: it is never logged, never put in an
error and never sent to the browser. Without it, searching and importing answer
503 with the code `not_configured`, and the page says so.

## What is imported

| From the event               | In Oracup                                                                                                                                         |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| The tournament and the event | A tournament named "Tournoi - Événement", with its dates, time zone and place                                                                     |
| The video game               | A game (found by name, or created)                                                                                                                |
| Entrants                     | Players (solo event) or teams with their players (team event), found again by their id at the source; one registration each, `registered`, seeded |
| The phase and its groups     | One stage; for a round robin, one group per phase group                                                                                           |
| Sets                         | The matches of the stage                                                                                                                          |
| Completed sets               | Results, entered like any other (version 1)                                                                                                       |
| `phases: []`                 | An upcoming tournament: the entrants, no stage                                                                                                    |

Missing characters, stages, games or scores are normal and never an error. A
disqualification has no score: it is entered as a win by the games to win.

The tournament is `origin = imported`, `read_only = true`, `published`, with
the source stored in `source_id` and the event's slug in `external_ref`. Each
run is a `source_import`; what start.gg answered is kept as received in
`source_record` (append-only), so an import can be replayed.

## How sets find their match

Our engine plans the bracket from the seeds. Each set is then placed on the
match with the same shape: same bracket, fed by the same seeds and the same
earlier matches (a hash of that shape is compared, so it depends neither on
how start.gg numbers its sets or its losers rounds, nor on the order of the
sets). Three habits of start.gg are handled: the losers of the first round
are sets of a hidden round (-2) that it never returns, the grand final reset
is a set fed twice by the grand final, and a team that goes through on a bye
is already in the slot of the next set. The games to win in each round (the
best-of) are read from the scores of the winners, and every score is entered
as "games to win" against what the loser won (a set won 1-0 in a round played
to 3 is entered 3-0, and a disqualification, which has no score, as a win).
If a set finds no match, the bracket of start.gg is not the one Oracup builds:
the import is refused, with the set named, rather than guessed.

Checked against real public events (read only, nothing kept): round robin
groups of 4 to 11 teams, and a double elimination of 16, are placed in full.
Our double elimination drops the losers of the odd winners rounds in the order
start.gg uses when asked to (`oddDrops: 'reverse_half_shift'`, see the
engine), and the stage keeps those matches.

## Formats and limits

- Imported: single elimination, double elimination (with or without the grand
  final reset), round robin (groups).
- A double elimination with byes in the losers bracket (a number of entrants
  that is not a power of two) is often refused: start.gg lays the first losers
  rounds out in its own way. The import says which set does not fit.
- Refused, with the format named in French: Swiss and every other format
  (matchmaking, race, elimination rounds, custom schedule...).
- An event with several phases is refused for now: only a single phase is
  imported. An elimination phase with several brackets is refused too.
- 256 entrants at most: each result recomputes the bracket, and a bigger event
  would not finish in time.
- The same event cannot be imported twice (409 `already_imported`).
- An imported tournament cannot be deleted from the admin pages (the
  read-only rule applies to deleting too).
- Synchronisation (keeping the tournament up to date) is a later ticket.

## Read-only

The server refuses (409, code `read_only`) every change to an imported
tournament's entrants, bracket, schedule and results, on `/tournaments/:id/*`
and `/matches/:id/*`. Still allowed: the points of the predictions
(`PUT /tournaments/:id/scoring`) and copying it into a tournament of your own.
Users still register nothing and predict as usual.

## Adding another source

Write a class that implements `TournamentSource`
(`apps/api/src/sources/source-types.ts`): `search`, `fetchEvent` (the
normalised `SourceEvent`), `configured`, `urlOf`. List it in
`SourcesModule`. The import service, the planner (`imports/source-bracket.ts`)
and the web page do not change.

## Tests

No test reaches the network: the connector is tested with invented answers
(`startgg.connector.spec.ts`), the HTTP client with a mocked `fetch`
(`startgg-api.spec.ts`, which checks the token never leaks), and the import end
to end with a fake source built from our own engine
(`apps/api/test/source-fixtures.ts`, `source-import.e2e-spec.ts`).
