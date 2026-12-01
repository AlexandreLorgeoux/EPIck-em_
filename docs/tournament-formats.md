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
| Swiss | Planned (ticket #77) | |
| Free-for-all | Planned (ticket #78) | |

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

