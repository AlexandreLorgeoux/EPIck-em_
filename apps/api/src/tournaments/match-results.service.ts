import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { fieldException } from '../common/validation-errors.js';
import {
  matchScore,
  roundsWinner,
  type RoundScores,
} from '../engine/result.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BracketRecomputeService } from './bracket-recompute.service.js';
import { BracketService } from './bracket.service.js';
import { RecordResultDto } from './dto/record-result.dto.js';
import { TournamentEventsService } from './tournament-events.service.js';

const teamName = { team: { select: { name: true } } } as const;

const scoreOf = (
  round: { scores: { slotPosition: number; score: number }[] },
  slot: number,
) => round.scores.find((s) => s.slotPosition === slot)?.score ?? 0;

@Injectable()
export class MatchResultsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly recompute: BracketRecomputeService,
    private readonly bracket: BracketService,
    private readonly events: TournamentEventsService,
  ) {}

  // Saves the raw result and moves the winner forward, in one transaction.
  // A match that already has a result gets a new version with a reason:
  // the earlier ones stay, append-only. Returns the updated bracket.
  async record(matchId: string, dto: RecordResultDto, user: AuthUser) {
    const [first, second] = dto.scores;
    const match = await this.prisma.match.findUnique({
      where: { id: matchId },
      select: { stage: { select: { tournamentId: true, format: true } } },
    });
    if (!match) throw new NotFoundException(`No match ${matchId}`);
    const { tournamentId, format } = match.stage;

    const winner = roundsWinner([[first, second]]);
    if (winner === null && format !== 'round_robin') {
      throw fieldException(
        'scores',
        'A match cannot end in a tie: enter the score that decided it',
      );
    }
    // A round robin match can end in a draw: no winner to declare
    if (winner === null && dto.winnerSlot !== null) {
      throw fieldException(
        'winnerSlot',
        'winnerSlot must be null for a draw: the scores are level',
      );
    }
    if (winner !== null && winner !== dto.winnerSlot) {
      throw fieldException(
        'winnerSlot',
        'winnerSlot must be the slot with the higher score',
      );
    }

    const version = await this.prisma.$transaction(async (tx) => {
      // Read under the lock, so the checks still hold when the result is saved
      await this.recompute.lock(tx, tournamentId);
      const current = await tx.match.findUniqueOrThrow({
        where: { id: matchId },
        select: {
          label: true,
          bestOf: true,
          outcome: { select: { state: true } },
          results: {
            orderBy: { version: 'desc' },
            take: 1,
            select: {
              id: true,
              version: true,
              declaredWinnerSlot: true,
              rounds: {
                orderBy: { number: 'asc' },
                select: {
                  scores: { select: { slotPosition: true, score: true } },
                },
              },
              entrants: {
                orderBy: { slotPosition: 'asc' },
                select: { registration: { select: teamName } },
              },
            },
          },
          slots: {
            orderBy: { position: 'asc' },
            select: {
              position: true,
              assignment: {
                include: { registration: { select: teamName } },
              },
            },
          },
        },
      });
      const assignments = current.slots.map((s) => s.assignment);
      if (current.outcome?.state === 'skipped') {
        throw new ConflictException(
          `${current.label} is not played: the winners bracket side won the grand final`,
        );
      }
      if (assignments.some((a) => a?.state === 'bye')) {
        throw new ConflictException(
          `${current.label} has a bye: there is no result to enter`,
        );
      }
      const previous = current.results[0];
      if (previous && !dto.reason) {
        throw fieldException(
          'reason',
          `reason is required to correct ${current.label}: say why the result changes`,
        );
      }
      if (assignments.some((a) => a?.state !== 'assigned')) {
        throw new ConflictException(
          `${current.label} cannot be played yet: both teams are not known`,
        );
      }
      // A best-of is entered as games won: the winner wins the majority
      if (current.bestOf > 1) {
        const needed = Math.ceil(current.bestOf / 2);
        if (Math.max(first, second) !== needed || first === second) {
          throw fieldException(
            'scores',
            `${current.label} is a best of ${current.bestOf}: enter the games won, the winner has ${needed}`,
          );
        }
      }

      // The reported teams are stored with the result (section 6.4), with
      // the score as one round: per-game scores come with the match page
      await tx.matchResult.create({
        data: {
          matchId,
          version: (previous?.version ?? 0) + 1,
          supersedesId: previous?.id,
          reason: dto.reason,
          outcomeKind: 'played',
          declaredWinnerSlot: dto.winnerSlot,
          reportedById: user.id,
          entrants: {
            create: current.slots.map((slot) => ({
              slotPosition: slot.position,
              registrationId: slot.assignment!.registrationId!,
            })),
          },
          rounds: {
            create: {
              number: 1,
              scores: {
                create: [
                  { slotPosition: 1, score: first },
                  { slotPosition: 2, score: second },
                ],
              },
            },
          },
        },
      });
      // Who changed what, when and why (ticket #51): a copy of the values,
      // so the log stays readable whatever changes later
      const entry = await tx.scoreAuditLog.create({
        data: {
          tournamentId,
          matchId,
          actorUserId: user.id,
          action: previous ? 'result_corrected' : 'result_recorded',
          oldValue: previous
            ? {
                version: previous.version,
                scores: matchScore(
                  previous.rounds.map((round): RoundScores => [
                    scoreOf(round, 1),
                    scoreOf(round, 2),
                  ]),
                ),
                winnerSlot: previous.declaredWinnerSlot,
                teams: previous.entrants.map(
                  (e) => e.registration.team?.name ?? null,
                ),
              }
            : undefined,
          newValue: {
            version: (previous?.version ?? 0) + 1,
            scores: [first, second],
            winnerSlot: dto.winnerSlot,
            teams: current.slots.map(
              (s) => s.assignment?.registration?.team?.name ?? null,
            ),
          },
          reason: dto.reason,
        },
      });
      await this.recompute.recompute(tx, tournamentId);
      return entry.id;
    });
    // Committed: everyone watching refetches the result, the bracket and
    // the ranking (ticket #52)
    this.events.publish(tournamentId, version, [
      { type: 'match-result', data: { matchId } },
      { type: 'bracket' },
      { type: 'leaderboard' },
    ]);
    return this.bracket.get(tournamentId, user);
  }
}
