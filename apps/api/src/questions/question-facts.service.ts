import { Injectable } from '@nestjs/common';
import type { QuestionFacts, QuestionMatch } from '../engine/questions.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ACTIVE_REGISTRATION } from '../tournaments/registration-queue.js';

export interface TournamentFacts extends QuestionFacts {
  // Name of each participant, by registration id
  names: Map<string, string>;
}

// Reads what the questions of a tournament depend on: its stages and
// matches, its participants and the statistics its results record
@Injectable()
export class QuestionFactsService {
  constructor(private readonly prisma: PrismaService) {}

  async read(
    tournamentIds: string[],
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<Map<string, TournamentFacts>> {
    const tournaments = await db.tournament.findMany({
      where: { id: { in: tournamentIds } },
      select: {
        id: true,
        origin: true,
        game: {
          select: {
            stats: {
              where: { type: 'choice', hidden: false },
              orderBy: { position: 'asc' },
              select: { id: true, name: true, options: true },
            },
          },
        },
        registrations: {
          where: ACTIVE_REGISTRATION,
          orderBy: { seed: { sort: 'asc', nulls: 'last' } },
          select: {
            id: true,
            team: { select: { name: true } },
            player: { select: { handle: true } },
          },
        },
        stages: {
          orderBy: { position: 'asc' },
          select: {
            format: true,
            params: true,
            advanceCount: true,
            pools: { select: { _count: { select: { members: true } } } },
            matches: {
              orderBy: [{ bracketRound: 'asc' }, { position: 'asc' }],
              select: {
                bracket: true,
                bracketRound: true,
                bestOf: true,
                scheduledAt: true,
                _count: { select: { results: true } },
                slots: {
                  select: {
                    feederKind: true,
                    assignment: { select: { registrationId: true } },
                  },
                },
              },
            },
          },
        },
      },
    });
    return new Map(
      tournaments.map((t) => [
        t.id,
        {
          names: new Map(
            t.registrations.map((r) => [
              r.id,
              r.team?.name ?? r.player?.handle ?? '',
            ]),
          ),
          participants: t.registrations.map((r) => r.id),
          // An imported tournament has the scores of its source, without
          // the statistics of each round. One value leaves no choice.
          choiceStats:
            t.origin === 'imported'
              ? []
              : t.game.stats.filter((s) => s.options.length > 1),
          stages: t.stages.map((stage) => ({
            format: stage.format,
            params: stage.params,
            advanceCount: stage.advanceCount,
            groups: stage.pools.length,
            members: stage.pools.reduce((sum, p) => sum + p._count.members, 0),
            matches: stage.matches.map((m): QuestionMatch => ({
              bracket: m.bracket,
              round: m.bracketRound,
              bestOf: m.bestOf,
              bye: m.slots.some((s) => s.feederKind === 'bye'),
              scheduledAt: m.scheduledAt,
              played: m._count.results > 0,
              participants: m.slots.flatMap(
                (s) => s.assignment?.registrationId ?? [],
              ),
            })),
          })),
        },
      ]),
    );
  }
}
