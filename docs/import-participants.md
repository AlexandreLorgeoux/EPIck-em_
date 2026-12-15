# Importing participants from a file

An admin prepares a tournament from a CSV or JSON file, for example one played offline, without creating each team and each player by hand (ticket #116). The tournament page, "Importer des participants", reads the file in the browser and sends its text to the API.

## Who and when

- Only an admin **who owns the tournament** (403 otherwise, checked by the API).
- Only before the tournament starts: a draft, or published with no bracket yet (409 after).
- Files up to 100,000 characters (about 2,000 lines) and 1,000 entries; a longer file is refused with the reason.

## The two steps

| Route | What it does |
|---|---|
| `POST /tournaments/:id/import/participants/preview` | `{ "format": "csv" \| "json", "content": "<the text>" }`. Writes nothing. Answers `{ valid, issues, summary, rows }`: every problem with its line or path, or, for a valid file, what would be created or updated. |
| `POST /tournaments/:id/import/participants` | The same body. Reads and checks the file again under the tournament's lock, then writes everything in one transaction. A file with any problem answers 422 with the `issues` and writes nothing. Answers the summary. |

The web page previews, shows the result, and imports only when the admin confirms. Cancelling writes nothing.

## CSV

One line per player; the first line names the columns. The separator is a comma, or a semicolon (a French spreadsheet saves that way). Quotes, a BOM and CRLF are read. Blank lines are skipped, and the line numbers in the problems are those of the file.

| Column | Meaning |
|---|---|
| `team` | The team name, 2 to 64 characters. Lines with the same name (any case) are the roster of one team. Leave it out, or empty, for a player entering alone (a solo tournament). |
| `player` | The player's handle, 2 to 32 characters, unique in the file whatever its case. A team line with no player is a team with an empty roster. |
| `tag` | The team's tag, 8 characters at most. |
| `seed` | The seed of the team (or the solo player), a whole number from 1 to 9999, unique in the file and in the tournament. Empty: not seeded. |
| `substitute` | `true`, `1`, `yes`, `oui` for a substitute; `false`, `0`, `no`, `non`, or empty for a starter. |
| `role` | The player's role in the team, 32 characters at most. |
| `field:<name>` | An extra answer stored with the registration (custom fields): `<name>` is lowercase letters, digits and `_`, starting with a letter; the value is up to 200 characters. |

On the lines of one team, `tag`, `seed` and the `field:` values may be given once; giving a different value on another line is a problem. Any other column is an "unknown column".

```csv
team,tag,seed,player,substitute,role,field:country
Alpha,ALP,1,nova,false,IGL,FR
Alpha,,,orion,true,,
Bravo,BRV,2,vega,,,BE
```

## JSON

```json
{
  "teams": [
    {
      "name": "Alpha", "tag": "ALP", "seed": 1,
      "fields": { "country": "FR" },
      "players": [
        { "handle": "nova", "role": "IGL" },
        { "handle": "orion", "substitute": true }
      ]
    }
  ],
  "players": [{ "handle": "solo-nova", "seed": 3, "fields": {} }]
}
```

`teams` for a team tournament, `players` for a solo one; the same rules as the columns above. A problem is located by its path, such as `teams[2].players[0]`. An unknown key is a problem.

## What is checked, before anything is written

Every problem has a `code`, its place, the column or key (`field`) and its numbers (`params`); the web page words each in French.

- **The file:** empty, not readable (a quote never closed, invalid JSON), too long, unknown or repeated columns, a missing `player` or `team` column, a line with more values than columns.
- **The entries:** a name missing or the wrong length, a tag or a role too long, a seed that is not a whole number or is given twice, a `substitute` that is neither true nor false, a bad field name or value, a team or a player listed twice, a team line that contradicts the first one of its team.
- **The kind of tournament:** teams in a solo tournament, players with no team in a team tournament.
- **What exists:** teams are found by name and players by handle, whatever the case.
  - An existing team or player **with no account** is reused, not copied or changed (its tag stays as it is): its players are added to its roster, and an entry already in the tournament is **updated** (seed, and the `field:` answers, merged with the old ones).
  - A player **with an account** is never imported: they join teams and tournaments themselves. Neither is a team **run by a captain** with an account.
  - A player who already belongs to **another team** is refused (a player is in one team at a time).
  - An entry **withdrawn, refused or disqualified** in this tournament is refused.
  - A seed another entry of the tournament already holds is refused.
- **The roster:** the starters and the substitutes that result (the existing ones and the new ones) must fit the tournament's team size (`PUT /tournaments/:id/registration`, default 1 starter and no substitute).
- **The places:** the entries that are not already in the tournament must fit the places left (`capacity`).

**One problem anywhere blocks the whole file**: nothing is created, updated or left behind.

## What an import writes

- One `source` row (`csv` or `json`), set on every team, player and registration it creates, so imported rows can be told apart.
- New teams (no captain: nobody has an account yet) and new players (no account), the roster memberships (starters, substitutes, roles), and a registration per team (or solo player) with the seed and the answers, `registered`: the admin adds them, so there is no approval and the places were checked.
- One `score_audit_log` entry, `participants_imported`, with the admin, the format, the source and the counts. Importing the same file again changes nothing but what the file says differently.
