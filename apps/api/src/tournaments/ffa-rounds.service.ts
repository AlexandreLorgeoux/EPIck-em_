import { ConflictException, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { planLobbies, type Cut } from '../engine/ffa.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BracketRecomputeService } from './bracket-recompute.service.js';
import { BracketService } from './bracket.service.js';
import { TournamentEventsService } from './tournament-events.service.js';

@Injectable()
export class FfaRoundsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly recompute: BracketRecomputeService,
    private readonly bracket: BracketService,
    private readonly events: TournamentEventsService,
  ) {}

  /**
   * Makes the lobbies of the next round of an FFA stage, once every lobby
   * of the current round is decided: the teams of that round, or only the
   * best after a cut, dealt by snake from the standings. The lobbies are
   * then fixed, like Swiss pairs. Returns the updated bracket.
   */
  async next(tournamentId: string, user: AuthUser) {
    const version = await this.prisma.$transaction(async (tx) => {
      // Read under the lock, so a result cannot land between check and save
      await this.recompute.lock(tx, tournamentId);
      const stage = await tx.stage.findFirstOrThrow({
        where: { tournamentId, format: 'ffa' },
        select: {
          id: true,
          params: true,
          pools: { select: { id: true } },
          standings: {
            orderBy: { rank: 'asc' },
            select: {
              registrationId: true,
              registration: {
                select: { seed: true, team: { select: { name: true } } },
              },
            },
          },
          matches: {
            select: {
              bracketRound: true,
              outcome: { select: { state: true } },
              slots: {
                select: { assignment: { select: { registrationId: true } } },
              },
            },
          },
        },
      });
      const params = stage.params as unknown as {
        rounds: number;
        lobbySize: number;
        cuts: Cut[];
      };
      const current = Math.max(...stage.matches.map((m) => m.bracketRound));
      if (current >= params.rounds) {
        throw new ConflictException(
          `All ${params.rounds} rounds are made: the FFA stage has no next round`,
        );
      }
      const ofRound = stage.matches.filter((m) => m.bracketRound === current);
      const left = ofRound.filter((m) => m.outcome?.state !== 'decided').length;
      if (left) {
        throw new ConflictException(
          `Round ${current} is not finished: ${left} ${left > 1 ? 'lobbies' : 'lobby'} left to play`,
        );
      }

      // The teams of this round, in standings order; a cut keeps the best
      const played = new Set(
        ofRound.flatMap((m) =>
          m.slots.map((s) => s.assignment?.registrationId),
        ),
      );
      const ranked = stage.standings.filter((s) =>
        played.has(s.registrationId),
      );
      const keep =
        params.cuts.find((c) => c.afterRound === current)?.keep ??
        ranked.length;
      const lobbies = planLobbies(
        ranked.slice(0, keep).map((s) => s.registration.seed!),
        params.lobbySize,
        current + 1,
        stage.matches.length + 1,
      );
      await this.bracket.saveLobbies(tx, stage.id, stage.pools[0].id, lobbies);
      const entry = await tx.scoreAuditLog.create({
        data: {
          tournamentId,
          actorUserId: user.id,
          action: 'round_generated',
          newValue: {
            round: current + 1,
            matches: lobbies.length,
            // Who the cut leaves out
            out: ranked
              .slice(keep)
              .map((s) => s.registration.team?.name ?? null),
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
