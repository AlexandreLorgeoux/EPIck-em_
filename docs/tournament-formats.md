# Tournament formats

How each stage format is planned and played by the engine
(`apps/api/src/engine`). The engine is pure: from the plan, the seeds and
the results, it computes who sits in every slot and how every match stands
(layer 1 of the cascade, [data-model.md](./data-model.md) section 6). Every
format below goes through the same recalculation, so a correction moves
everything after it, predictions included.

| Format | Status | Engine |
| --- | --- | --- |
| Single elimination | Done (sprint 2) | `single-elimination.ts` |
| Double elimination | Done (ticket #75) | `double-elimination.ts` |
| Round robin | Done (ticket #76) | `round-robin.ts` |
| Swiss | Done (ticket #77) | `swiss.ts` |
| Free-for-all | Done (ticket #78) | `ffa.ts` |

A round robin or a Swiss stage can lead to a final bracket: see
[Stage chaining](#stage-chaining) (ticket #79, `stages.ts`).

## Common rules

- **Slots and feeders.** A match has two slots. Each slot says where its
  participant comes from: a seed, a bye, or the winner or loser of an
  earlier match. Who actually sits there is derived, never stored by hand.
- **Byes.** When the number of participants is not a power of two, the
  missing places are byes, given to the top seeds. A participant facing a
  bye goes through without playing; no match ever has two byes.
- **Seeding.** The best seeds meet as late as possible: with 8 seeds, round
  1 is 1-8, 4-5, 2-7 and 3-6.
- **Best-of.** Each match is a best of 1, 3 or 5, set for the whole stage at
  generation and per round afterwards (`PUT /tournaments/:id/bracket/best-of`)
  until the round is played. A best of 3 or 5 is entered as games won: the
  winner has 2 or 3.
- **Forfeits.** A forfeit is a result with a declared winner and no score.
  It moves the bracket like a played result: the winner goes up and, in
  double elimination, the loser drops to the losers bracket.
- **Labels.** Matches are numbered "Match 1", "Match 2"...: the winners
  bracket first, then the losers bracket, then the grand final.

## Single elimination

One loss and a participant is out. Round r has half the matches of round
r - 1; the winners of matches 1 and 2 of a round meet in match 1 of the next.
n participants play n - 1 matches.

## Double elimination

Two losses and a participant is out. Three parts, played in this order:

1. **Winners bracket**: the single-elimination bracket above.
2. **Losers bracket**: where the losers of the winners bracket drop.
3. **Grand final**: the winner of the winners bracket (slot 1) against the
   winner of the losers bracket (slot 2).

### Losers bracket

With k winners rounds, the losers bracket has 2(k - 1) rounds:

- **Round 1**: the losers of winners round 1, in pairs (losers of matches 1
  and 2, of matches 3 and 4...).
- **Drop rounds** (2, 4, 6...): the survivors of the losers bracket meet the
  losers of the next winners round.
- **Survivor rounds** (3, 5...): the survivors play each other, to halve
  their number before the next drop round.

**Placement rule.** In the drop rounds, the losers of a winners round come
in **reversed order** the first time, then with the **halves swapped** the
next time, and so on alternately. With 8 participants, the loser of the top
semi-final meets the survivor of the bottom half, and the other way round.
This keeps a participant that drops from meeting again soon the part of the
bracket it came from. It is the rule most bracket tools use.

**Byes.** A match with a bye in winners round 1 has no loser, so some losers
bracket slots never get anybody. Such a losers bracket match is removed: the
participant that would have played it goes straight to the next match, and
a match left with nobody disappears too. The remaining rounds are numbered
from 1 without gaps. Every losers bracket match is therefore played.

With 2 participants there is no losers bracket: the grand final is a rematch
of the only match.

### Grand final and reset

The stage chooses whether the grand final can be **reset**
(`grandFinalReset`, true by default):

- The winners bracket side wins the grand final: the tournament is over. The
  reset match is `skipped`: it is not played, takes no result, and any
  prediction on it is cancelled.
- The losers bracket side wins: both sides have lost once, so the reset is
  played between the same two participants, on the same sides, and decides
  the tournament.

Without a reset, the grand final decides the tournament whoever wins it.

n participants play 2n - 2 matches, plus the reset when it is played.

### Points of predictions

Later matches are worth more (`round_increment`, see
[database-schema.md](./database-schema.md)). In double elimination, the
round a match counts as is:

| Part | Counts as |
| --- | --- |
| Winners round r | r |
| Losers round r | floor(r / 2) + 1, the winners round of the participants it receives |
| Grand final and reset | one more than the winners final |

### Example: 4 participants with a reset

| Match | Part | Slot 1 | Slot 2 |
| --- | --- | --- | --- |
| Match 1 | Winners round 1 | Seed 1 | Seed 4 |
| Match 2 | Winners round 1 | Seed 2 | Seed 3 |
| Match 3 | Winners final | Winner of Match 1 | Winner of Match 2 |
| Match 4 | Losers round 1 | Loser of Match 1 | Loser of Match 2 |
| Match 5 | Losers final | Winner of Match 4 | Loser of Match 3 |
| Match 6 | Grand final | Winner of Match 3 | Winner of Match 5 |
| Match 7 | Reset, if needed | Winner of Match 3 | Winner of Match 5 |

### Tests

`double-elimination.spec.ts` checks the plans for 2, 4, 5, 8, 13 and 16
participants, and plays every stage from 2 to 17 participants to the end:
each participant but the champion is out after exactly two losses.
`test/double-elimination.e2e-spec.ts` covers generation, the reset, a
forfeit, best-of rules and a correction compared with a full rebuild.

## Round robin

Participants are split into **groups** (*poules*), and everyone meets
everyone in their group once. Matches never feed other matches: what counts
is the **standings** of each group.

### Groups

`POST /tournaments/:id/bracket` with `format: "round_robin"` takes `groups`
(1 by default) and `groupDraw`:

- `snake` (default): seeds are dealt like a snake. With 3 groups, seeds 1,
  2, 3 open groups A, B, C, then 4, 5, 6 go to C, B, A, then 7, 8, 9 to A, B,
  C. Every group gets a fair share of strong and weak seeds.
- `manual`: `groupTeams` lists the team ids of each group, best first. Every
  team of the tournament appears once, at least 2 per group.

Groups are named A, B, C... Who plays in which group (`pool_member`) is
written when the stage starts, then frozen.

### Schedule

Each group is planned by the **circle method**: one participant stays in
place, the others turn around it after each round. With k participants
there are k - 1 rounds (*journées*) where everybody plays once. With an odd
number, one extra place is a rest: k rounds, and each participant rests
once. All groups play the same rounds, and matches are numbered round by
round, group by group. The participant that stays in place swaps sides
every other round, so nobody is always slot 1.

### Results and draws

A round robin match can end in a **draw**: level scores, `winnerSlot: null`.
Elimination brackets still refuse level scores. A best of 3 or 5 never ends
in a draw. A draw is a decided match with no winner: predictions on it are
`wrong`, since a pick is a team.

### Points and standings

The stage sets the points of a win, a draw and a loss (`points`, 3, 1 and 0
by default). The standings are layer 2 of the cascade (`stage_standing`),
recomputed with every result, correction and rebuild. Participants are
ranked by points, then, between participants on the same points:

1. **Head-to-head**: the points of the matches between them only, read
   among everybody on those points;
2. **Round difference**: rounds (or goals, in a best of 1) won minus lost;
3. **Rounds won**;
4. **Seed** inside the group, so the order is always complete.

Each row says which of these put it ahead of the next one on the same
points (`tiebreak`), and the web page says it in words ("Devant Bravo grâce
à la confrontation directe").

Every round robin match counts as round 1 for the points of predictions.

### Example: a group of 4

| Round | Matches |
| --- | --- |
| 1 | 1 - 4, 2 - 3 |
| 2 | 3 - 1, 4 - 2 |
| 3 | 1 - 2, 3 - 4 |

### Tests

`round-robin.spec.ts` checks the snake, that every pair meets once in
groups of 2 to 8 with nobody playing twice in a round, the rests, draws and
each tiebreak. `test/round-robin.e2e-spec.ts` covers generation (snake,
manual, errors), draws, standings with another points scale, a correction
compared with a full rebuild, and predictions on a draw.

## Swiss

Every round pairs participants **with the same number of wins** who have
not met yet. Nobody is knocked out: after the last round, the standings
rank everybody. Rounds are paired **one at a time**, from the standings of
the rounds before, so round N + 1 only exists once round N is played.

### Rounds

`POST /tournaments/:id/bracket` with `format: "swiss"` takes `rounds`:
⌈log2(n)⌉ by default for n participants (3 for 8, 4 for 9 to 16), enough
for a single participant to win them all. It is n - 1 at most: past that,
two participants would have to meet twice. The value is kept in
`stage.params.rounds`. A Swiss stage is one `pool` with every participant
in it, so it shares the standings of a round robin.

Generation pairs round 1 only. `POST /tournaments/:id/bracket/rounds`
(admin) pairs the next one, and answers `409` while a match of the current
round is not decided, or once every round is paired. The new matches keep
the best-of of the round before; `PUT .../best-of` changes it until they
are played. Each pairing writes a `round_generated` entry in the audit log
and tells the live page to reload the bracket.

### Pairing

Participants are ranked by points, then seed. Inside a group on the same
points, the top half meets the bottom half: with 8 at 0 points in round
1, 1-5, 2-6, 3-7, 4-8. A participant left alone in its group meets the
best of the next group down.

- **No rematch.** When the preferred opponent was already met, the next one
  is tried, back-tracking if the rest of the round cannot be paired. If no
  pairing without a rematch is left, the request is refused (`409`).
- **Byes.** With an odd count, the lowest ranked participant who has not
  had a bye sits the round out. A bye is given **once** per participant at
  most, and counts as a win with no rounds.

Pairings are frozen once made: a correction to an earlier round moves the
standings, never the pairs already played.

### Standings

A win is worth 1 point: the points are the wins, byes included. Swiss
matches never end in a draw. Between participants on the same points:

1. **Buchholz**: the sum of the points of the opponents met, so the harder
   schedule goes ahead (a bye adds nothing);
2. **Head-to-head**, among everybody still level;
3. **Round difference**, **rounds won**, then **seed**, as in a round robin.

`stage_standing.buchholz` keeps the score, shown in its own column, and
`tiebreak` says which rule put a row ahead of the next ("Devant Bravo
grâce au Buchholz : ses adversaires ont gagné plus de matchs").

Every Swiss match counts as round 1 for the points of predictions. The
tournament is finished once every round is paired and played: rounds not
paired yet count as matches to play.

### Example: 8 participants, the better seed always wins

| Round | Points before | Pairs |
| --- | --- | --- |
| 1 | everybody 0 | 1 - 5, 2 - 6, 3 - 7, 4 - 8 |
| 2 | 1 to 4 on 1, 5 to 8 on 0 | 1 - 3, 2 - 4, 5 - 7, 6 - 8 |
| 3 | 1, 2 on 2; 3 to 6 on 1; 7, 8 on 0 | 1 - 2, 3 - 5, 4 - 6, 7 - 8 |

After round 3, 2, 3 and 4 have 2 wins each: Buchholz 6, 5 and 3 rank them
in that order.

### Tests

`swiss.spec.ts` checks the default and maximum rounds, round 1, pairing on
the same points, byes given once, no rematch over full schedules (4 to 16
participants), the fallback when the preferred opponent was met, an
impossible round, and the Buchholz and head-to-head tiebreaks.
`test/swiss.e2e-spec.ts` covers generation, the next round (refused while
a match is left, refused after the last), a full stage without a rematch,
byes, the best-of, access rules, draws refused, and standings after each
result compared with a full rebuild.

## Free-for-all

Every match is a **lobby** of 2 to 16 participants, ranked by placement:
1 for the winner. Each place is worth points from the stage's scale, and
the standings sum them over the rounds. Settings, in `stage.params`:
`rounds` (3 by default), `lobbySize` (16 at most), `points` (the 1st, 2nd...
place, `[10, 7, 5, 4, 3, 2, 1]` by default, never growing; a place past the
list is worth 0) and `cuts`.

### Rounds and lobbies

Rounds are made one at a time, like Swiss rounds: round 1 when the stage
starts, then `POST /tournaments/:id/bracket/rounds` once every lobby of
the round is decided. Participants are ranked (by seed for round 1, by the
standings after) and dealt by snake into as few lobbies as the size
allows, so their sizes differ by one at most and every lobby gets strong
and weak participants alike: 7 participants in lobbies of 4 give 1, 4, 5
and 2, 3, 6, 7. Lobbies are labelled "Lobby 1", "Lobby 2"... across the
stage, and are fixed once made.

A **cut** (`{ afterRound, keep }`) keeps only the `keep` best of a round
for the next one. Cuts come after different rounds, before the last, and
keep fewer participants than play the round. The number of lobbies in all
is known when the stage starts, so the tournament is finished once the
last round is played.

### Results

The admin enters the place of each participant (`POST
/matches/:id/placements`), each place once. The lobby is decided, won by
the 1st place; nobody "loses" it. A correction is a new version with a
reason, and moves the standings; a result naming other teams than the
lobby holds is stale, as in a bracket. For predictions, a lobby counts as
round 1 and only its winner is predicted, without a score.

### Standings

Participants cut from a round rank after everybody who plays it. Then by
points and, between participants on the same points:

1. **Best placement**: the best place reached in a lobby;
2. **Wins**: the number of 1st places;
3. **Seed**.

`stage_standing.best_placement` keeps the best place, `wins` the 1st
places, and `tiebreak` says which rule put a row ahead of the next one
("Devant Bravo grâce à sa meilleure place dans un lobby").

### Tests

`ffa.spec.ts` checks the points scale (places past it worth 0), round
sizes after cuts, lobbies by snake, a lobby's outcome and stale results,
points summed over rounds, the best placement, wins and seed tiebreaks,
cut participants ranked last, and wrong placements.
`test/ffa.e2e-spec.ts` covers generation and refused settings, placements
scored and refused next to their slot, a correction compared with a full
rebuild, a prediction on a lobby's winner, the next round from the
standings, and a cut.

## Stage chaining

A round robin or a Swiss stage can be followed by a **final stage**, a
single or double elimination bracket played by its best teams ("top 2 of
each group go to the final bracket"). Both stages are planned when the
tournament starts (`finalStage` in `POST /tournaments/:id/bracket`).

- **Placements.** Each first-round slot of the final names a rank in a
  group of the first stage: "1er du groupe A", "2e du groupe B" (a
  `stage_rank` feeder). The bracket is planned for seeds 1 to n, and seed
  k takes the k-th placement.
- **Seeding.** `auto` takes the first `perGroup` of every group, the first
  of every group as the best seeds: with 2 groups and 2 per group, the
  seeds are 1A, 1B, 2A, 2B, so round 1 is 1A - 2B and 1B - 2A. With 2 or 4
  groups, two teams of the same group cannot meet in the first round.
  `manual` takes the list of placements the admin gives, in seed order.
- **Opening.** The final's slots stay open until every match of the first
  stage is decided (and, for a Swiss stage, every round paired): a final
  never starts on a temporary order. Then each slot takes the team at
  its rank in the standings.
- **Corrections.** The recalculation plays the stages in order: the
  first stage's bracket and standings, then the final with the teams
  they qualify. A correction that changes a rank moves the team in the
  final, and a final result that names the team no longer there becomes
  `stale`, as in any bracket. A full rebuild gives the same rows.
- **Labels and points.** The final's matches are numbered after the first
  stage's. For predictions, the final's rounds count from 1 like a bracket
  on its own; group and Swiss matches count as round 1.
- **Finished.** The tournament is finished once the final is.

Limits: only a round robin or a Swiss stage can lead to another stage
(their standings rank everybody), and that stage is an elimination
bracket. A tournament has at most these two stages. There is no
`qualifier` table: who goes through is read from the standings and the
final's slots.

### Tests

`stages.spec.ts` checks the auto order, first rounds without two teams of
a group with 2 or 4 groups, byes, numbering, rank feeders before and after
the first stage is complete, and when a stage is complete.
`test/stage-chaining.e2e-spec.ts` covers groups then a double elimination:
the planned final, manual placements, refused settings, the final opening
with the last group match, a correction that moves a qualified team (with
a stale final result and a full rebuild), the tournament finished by the
final, and a Swiss stage then a final.
