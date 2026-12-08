import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { pairSwiss, planSwissRound } from '../engine/swiss.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BracketRecomputeService } from './bracket-recompute.service.js';
import { BracketService } from './bracket.service.js';
import { FfaRoundsService } from './ffa-rounds.service.js';
import { TournamentEventsService } from './tournament-events.service.js';

@Injectable()
export class SwissRoundsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly recompute: BracketRecomputeService,
    private readonly bracket: BracketService,
    private readonly events: TournamentEventsService,
    private readonly ffa: FfaRoundsService,
  ) {}

  /**
   * Pairs the next round of a Swiss stage from the standings, once every
   * match of the current round is decided. The pairs are then fixed: a
   * result corrected later moves the standings, not the pairs. Returns the
   * updated bracket.
   */
  async next(tournamentId: string, user: AuthUser) {
    // An FFA stage is played round by round too, with lobbies
    const ffa = await this.prisma.stage.findFirst({
      where: { tournamentId, format: 'ffa' },
      select: { id: true },
    });
    if (ffa) return this.ffa.next(tournamentId, user);
    const version = await this.prisma.$transaction(async (tx) => {
      // Read under the lock, so a result cannot land between check and save
      await this.recompute.lock(tx, tournamentId);
      const stage = await tx.stage.findFirst({
        where: { tournamentId, format: 'swiss' },
        select: {
          id: true,
          params: true,
          pools: { select: { id: true } },
          standings: {
            select: {
              registrationId: true,
              points: true,
              registration: {
                select: { seed: true, team: { select: { name: true } } },
              },
            },
          },
          matches: {
            orderBy: [{ bracketRound: 'asc' }, { position: 'asc' }],
            select: {
              bracketRound: true,
              bestOf: true,
              outcome: { select: { state: true } },
              slots: {
                select: { assignment: { select: { registrationId: true } } },
              },
            },
          },
        },
      });
      if (!stage) {
        throw new NotFoundException(
          'This tournament has no Swiss or FFA stage: only those are played round by round',
        );
      }
      const total = (stage.params as { rounds: number }).rounds;
      const current = Math.max(...stage.matches.map((m) => m.bracketRound));
      if (current >= total) {
        throw new ConflictException(
          `All ${total} rounds are paired: the Swiss stage has no next round`,
        );
      }
      const left = stage.matches.filter(
        (m) => m.bracketRound === current && m.outcome?.state !== 'decided',
      ).length;
      if (left) {
        throw new ConflictException(
          `Round ${current} is not finished: ${left} match${left > 1 ? 'es' : ''} left to play`,
        );
      }

      // Who met whom, and who had a bye, from the rounds so far
      const met = new Map<string, Set<string>>(
        stage.standings.map((s) => [s.registrationId, new Set()]),
      );
      const played = new Map<number, Set<string>>();
      for (const match of stage.matches) {
        const [a, b] = match.slots.map((s) => s.assignment?.registrationId);
        if (!a || !b) continue;
        met.get(a)?.add(b);
        met.get(b)?.add(a);
        const round = played.get(match.bracketRound) ?? new Set();
        played.set(match.bracketRound, round.add(a).add(b));
      }
      const seedOf = new Map(
        stage.standings.map((s) => [s.registrationId, s.registration.seed!]),
      );
      const entries = stage.standings.map((s) => ({
        seed: seedOf.get(s.registrationId)!,
        points: s.points,
        met: new Set(
          [...met.get(s.registrationId)!].map((r) => seedOf.get(r)!),
        ),
        hadBye: [...played.values()].some((r) => !r.has(s.registrationId)),
      }));

      const round = current + 1;
      let next: ReturnType<typeof pairSwiss>;
      try {
        next = pairSwiss(entries);
      } catch {
        throw new ConflictException(
          `Round ${round} cannot be paired: every remaining pairing makes two teams meet twice`,
        );
      }
      const plan = planSwissRound(round, next.pairs, stage.matches.length + 1);
      // Same best-of as the round before; PUT .../best-of changes it
      const bestOf = stage.matches.at(-1)!.bestOf;
      const matches = await tx.match.createManyAndReturn({
        data: plan.map((m) => ({
          stageId: stage.id,
          poolId: stage.pools[0].id,
          bracket: m.bracket,
          bracketRound: m.round,
          position: m.position,
          label: m.label,
          bestOf,
        })),
        select: { id: true, position: true },
      });
      await tx.matchSlot.createMany({
        data: plan.flatMap((m) =>
          m.slots.map((feeder, i) => ({
            matchId: matches.find((row) => row.position === m.position)!.id,
            position: i + 1,
            feederKind: 'seed' as const,
            seedNumber: feeder.kind === 'seed' ? feeder.seed : null,
          })),
        ),
      });
      const byeTeam = stage.standings.find(
        (s) => s.registration.seed === next.bye,
      );
      const entry = await tx.scoreAuditLog.create({
        data: {
          tournamentId,
          actorUserId: user.id,
          action: 'round_generated',
          newValue: {
            round,
            matches: plan.length,
            bye: byeTeam?.registration.team?.name ?? null,
          },
        },
      });
      await this.recompute.recompute(tx, tournamentId);
      return entry.id;
    });
    this.events.publish(tournamentId, version, [{ type: 'bracket' }]);
    return this.bracket.get(tournamentId, user, 1);
  }
}
