import {
  concernedMatches,
  questionLock,
  type QuestionTemplateCode,
} from '../engine/questions.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { TournamentFacts } from './question-facts.service.js';

const participantName = {
  select: {
    team: { select: { name: true } },
    player: { select: { handle: true } },
  },
} as const;

export const questionInclude = {
  template: { select: { code: true, picks: true } },
  options: {
    orderBy: { position: 'asc' },
    include: { registration: participantName },
  },
  _count: { select: { answers: true } },
} satisfies Prisma.QuestionInclude;

export type QuestionRow = Prisma.QuestionGetPayload<{
  include: typeof questionInclude;
}>;

export const codeOf = (row: { template: { code: string } }) =>
  row.template.code as QuestionTemplateCode;

// The lock, by the server clock: never trust a time sent by the client
export const lockOf = (row: QuestionRow, facts: TournamentFacts) =>
  questionLock(
    { cancelled: row.voidedAt !== null, locksAt: row.locksAt },
    concernedMatches(codeOf(row), facts, row.registrationId),
    new Date(),
  );

export function toQuestion(row: QuestionRow, facts: TournamentFacts) {
  const lock = lockOf(row, facts);
  return {
    id: row.id,
    template: codeOf(row),
    prompt: row.prompt,
    points: row.points,
    // How many options an answer picks
    picks: row.template.picks,
    options: row.options.map((o) => ({
      id: o.id,
      // The current name of a team renamed since
      label:
        o.registration?.team?.name ?? o.registration?.player?.handle ?? o.label,
    })),
    // The time the admin chose; null follows the first match concerned
    locksAt: row.locksAt,
    lock,
    // Someone answered: it can only be cancelled. Not how many, which
    // would hint at what others think before the lock.
    answered: row._count.answers > 0,
    cancelledReason: row.voidedReason,
  };
}
