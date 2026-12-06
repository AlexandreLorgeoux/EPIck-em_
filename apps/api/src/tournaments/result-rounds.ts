// Checks the detail of a result, round by round, against the match and
// its game's statistics, and turns it into rows to save. Pure: the
// service reads the data, this decides. Errors name the field the form
// shows them next to: "rounds.0.scores", "rounds.0.stats.<statId>"...
import { fieldException } from '../common/validation-errors.js';
import { matchScore, type RoundScores } from '../engine/result.js';
import type { RoundDto, RoundStatDto } from './dto/record-result.dto.js';

export interface StatDefinition {
  id: string;
  name: string;
  type: 'number' | 'choice' | 'player';
  scope: 'round' | 'team' | 'player';
  options: string[];
  hidden: boolean;
}

// The players of each slot, by id, with their handle for messages
export type Roster = Map<string, { handle: string; slot: 1 | 2 }>;

export interface RoundStatRow {
  statId: string;
  slotPosition: number | null;
  playerId: string | null;
  numberValue: number | null;
  choiceValue: string | null;
  playerValueId: string | null;
}

const LIMIT = 1_000_000;

// The rounds must tell the same story as the score: one round for a
// best of 1, and for a best-of the games won, with no round played after
// the match was decided
export function checkRounds(
  rounds: readonly RoundDto[],
  scores: readonly [number, number],
  bestOf: number,
  label: string,
) {
  const pairs = rounds.map((r): RoundScores => [r.scores[0], r.scores[1]]);
  if (bestOf === 1) {
    if (rounds.length !== 1) {
      throw fieldException(
        'rounds',
        `${label} is a best of 1: enter one round`,
      );
    }
  } else {
    if (rounds.length > bestOf) {
      throw fieldException(
        'rounds',
        `${label} is a best of ${bestOf}: enter ${bestOf} rounds or fewer`,
      );
    }
    const needed = Math.ceil(bestOf / 2);
    const won = [0, 0];
    pairs.forEach(([a, b], i) => {
      if (a === b) {
        throw fieldException(
          `rounds.${i}.scores`,
          `round ${i + 1} cannot end in a tie: enter the score that decided it`,
        );
      }
      if (Math.max(won[0], won[1]) === needed) {
        throw fieldException(
          `rounds.${i}.scores`,
          `round ${i + 1} was not played: the match was over after round ${i}`,
        );
      }
      won[a > b ? 0 : 1]++;
    });
  }
  const [first, second] = matchScore(pairs);
  if (first !== scores[0] || second !== scores[1]) {
    throw fieldException(
      'scores',
      `scores must match the rounds: ${first}-${second}`,
    );
  }
}

// Where a value goes in the form: the statistic, then its team or player
export const statField = (round: number, value: RoundStatDto) =>
  [`rounds.${round}.stats.${value.statId}`, value.slot, value.playerId]
    .filter((part) => part !== undefined)
    .join('.');

// The statistic values of one round, checked and ready to save. A hidden
// statistic is refused unless `kept` has it: a correction may keep the
// values the previous version recorded.
export function roundStatRows(
  round: number,
  values: readonly RoundStatDto[],
  stats: ReadonlyMap<string, StatDefinition>,
  roster: Roster,
  kept: ReadonlySet<string> = new Set(),
): RoundStatRow[] {
  const seen = new Set<string>();
  return values.map((value) => {
    const field = statField(round, value);
    const fail = (message: string) => fieldException(field, message);
    const stat = stats.get(value.statId);
    if (!stat) throw fail('statId is not a statistic of the game played');
    if (stat.hidden && !kept.has(stat.id)) {
      throw fail(`${stat.name} is hidden: it is no longer recorded`);
    }
    if (seen.has(field)) throw fail(`${stat.name} is entered twice`);
    seen.add(field);

    // Who the value is about
    if (stat.scope === 'round' && (value.slot || value.playerId)) {
      throw fail(
        `${stat.name} is recorded for the round, not for a team or player`,
      );
    }
    if (stat.scope === 'team' && (!value.slot || value.playerId)) {
      throw fail(`${stat.name} is recorded per team: give the slot`);
    }
    if (stat.scope === 'player') {
      if (!value.playerId || value.slot) {
        throw fail(`${stat.name} is recorded per player: give the player`);
      }
      if (!roster.has(value.playerId)) {
        throw fail(`playerId is not a player of this match`);
      }
    }

    const row: RoundStatRow = {
      statId: stat.id,
      slotPosition: value.slot ?? null,
      playerId: value.playerId ?? null,
      numberValue: null,
      choiceValue: null,
      playerValueId: null,
    };
    if (stat.type === 'number') {
      const n = value.value;
      if (
        typeof n !== 'number' ||
        !Number.isInteger(n) ||
        Math.abs(n) > LIMIT
      ) {
        throw fail(`${stat.name} must be a whole number`);
      }
      row.numberValue = n;
    } else if (stat.type === 'choice') {
      if (
        typeof value.value !== 'string' ||
        !stat.options.includes(value.value)
      ) {
        throw fail(`${stat.name} must be one of its listed values`);
      }
      row.choiceValue = value.value;
    } else {
      if (typeof value.value !== 'string' || !roster.has(value.value)) {
        throw fail(`${stat.name} must be a player of this match`);
      }
      row.playerValueId = value.value;
    }
    return row;
  });
}

// A saved value as the API returns it, the same shape the form sends
export function statValue(row: RoundStatRow): RoundStatDto {
  return {
    statId: row.statId,
    ...(row.slotPosition !== null && { slot: row.slotPosition as 1 | 2 }),
    ...(row.playerId !== null && { playerId: row.playerId }),
    value: row.numberValue ?? row.choiceValue ?? row.playerValueId ?? '',
  };
}
