# Importing results from a file

An admin loads the results of many matches from a CSV or JSON file, for example a tournament played offline, and the normal recalculation updates the bracket, the predictions and the standings (ticket #117). The results page of the tournament, "Importer des résultats", reads the file in the browser and sends its text to the API.

## Who and when

- Only an admin **who owns the tournament** (403 otherwise, checked by the API).
- Only once the bracket exists (409 before). It is the same for a running tournament and for corrections after it.
- Files up to 100,000 characters and 500 results. FFA lobbies take their placements one by one (`POST /matches/:id/placements`), not by file: a line that names one is refused.

## The two steps

| Route | What it does |
|---|---|
| `POST /tournaments/:id/import/results/preview` | `{ "format": "csv" \| "json", "content": "<the text>" }`. Keeps nothing. Answers `{ valid, issues, summary, changes }`: every problem with its line or path, or, for a valid file, each change as it would be made (the match, its teams, the score, the winner, and what it corrects). |
| `POST /tournaments/:id/import/results` | The same body. Enters the results for real. A file with any problem answers 422 with the `issues` and keeps nothing. Answers the summary `{ results, recorded, corrected }`. |

The web page previews, shows the changes, and imports only when the admin confirms.

## The same path as a manual result

Each line goes through `MatchResultsService`, the code behind `POST /matches/:id/result`: the checks, the raw write (a new `match_result` version, append-only), the audit entry (`result_recorded` or `result_corrected`, with the admin and the reason) and the recomputation of the bracket, standings and predictions. The lines run one after the other in **one transaction**, under the tournament's lock, so the winner of a round feeds the next one.

- The matches can be in **any order** in the file: a match whose teams are not known yet (its feeders have no result) is tried again after the others.
- One refusal anywhere forgets the whole file: nothing is written, no audit entry, no change to the bracket.
- A **preview runs the same import for real, then rolls it back**, so what it shows is what the import will do, with the words of the normal path for each refusal.
- After the commit, the live events tell the open pages to reload, and one `score_audit_log` entry, `results_imported`, records the import (the admin, the format, the counts).

## Corrections

A match that already has a result changes only with a `reason`: the line is a **new version** with its reason, and the old one stays. Without a reason the line is refused ("reason is required to correct ..."). A line that repeats the existing result (same scores and winner) is refused as `unchanged`.

## CSV

One line per match; the first line names the columns. The separator is a comma, or a semicolon. Quotes, a BOM and CRLF are read; the line numbers in the problems are those of the file.

| Column | Meaning |
|---|---|
| `round` | The round of the bracket, from 1 (the Swiss round for a Swiss stage). Required. |
| `match` | The place of the match in its round, from 1, as the bracket lists them. Required. |
| `score1`, `score2` | The scores of slot 1 and slot 2, whole numbers from 0. Required. |
| `stage` | The stage, from 1 (the first). Empty: 1. |
| `bracket` | `winners`, `losers` or `grand_final`. Empty: `winners`. |
| `winner` | `1`, `2` or `draw` (a round robin only). Empty: the higher score wins. If given, it must match the scores. |
| `reason` | Why a result that exists changes, 3 to 500 characters. |

Any other column is an "unknown column". A match is named by its stage, bracket, round and place; naming the same match twice is a problem.

```csv
round,match,score1,score2,winner,reason
1,1,2,0,,
1,2,1,2,2,
2,1,3,2,1,
```

## JSON

```json
{
  "results": [
    {
      "stage": 1, "bracket": "winners", "round": 1, "match": 1,
      "scores": [2, 0], "winner": 1,
      "rounds": [
        {
          "scores": [2, 0],
          "stats": [
            { "stat": "Kills", "slot": 1, "value": 12 },
            { "stat": "MVP", "value": "nova" }
          ]
        }
      ]
    }
  ]
}
```

The same rules as the columns. `rounds` is the detail game by game (one for a best of 1; for a best of, the games won must add up to `scores`), with the game's statistics **by name** (any case): `slot` for a team statistic, `player` (the handle) for a player statistic, and for an MVP the `value` is a handle. A statistic or a player that does not exist, a value that does not fit its type or a player who is not in the match is refused with the words of the normal path. A problem is located by its path, such as `results[2].rounds[0].stats[1]`.

## What is checked, before anything is kept

Every problem has a `code`, its place (line or path), the column or key (`field`) and its numbers (`params`); the web page words each in French.

- **The file:** empty, not readable, too long, unknown or repeated columns, a missing required column, a line with more values than columns, an unknown key.
- **The values:** whole numbers in range, a `bracket`, a `winner`, a `reason` of the right length, `rounds` and statistics of the right shape.
- **The tournament:** an unknown match (stage, bracket, round, place), the same match twice, a result that is unchanged, a match that cannot be played yet (and no line of the file feeds it).
- **The normal path:** a score that does not match the winner, a tie that decides nothing, a best of whose games do not add up, a bye, a match that was not played, a statistic or player the game does not know, a reason that is missing for a correction. All keep their own words.

The game's statistics are optional, so no statistic is "required": a line without them is valid.
