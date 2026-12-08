import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BracketRecomputeService } from './bracket-recompute.service.js';
import { BracketService } from './bracket.service.js';
import { SetBestOfDto } from './dto/set-best-of.dto.js';
import { TournamentEventsService } from './tournament-events.service.js';

@Injectable()
export class RoundBestOfService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly recompute: BracketRecomputeService,
    private readonly bracket: BracketService,
    private readonly events: TournamentEventsService,
  ) {}

  /**
   * Sets the best-of of every match of a round (BO1, BO3, BO5). Only
   * before the round is played: a result entered as games won would no
   * longer match. Returns the updated bracket.
   */
  async set(tournamentId: string, dto: SetBestOfDto, user: AuthUser) {
    const stage = dto.stage ?? 1;
    const where = {
      stage: { tournamentId, position: stage },
      bracket: dto.bracket,
      bracketRound: dto.round,
    };
    const version = await this.prisma.$transaction(async (tx) => {
      // Read under the lock, so a result cannot land between check and save
      await this.recompute.lock(tx, tournamentId);
      const matches = await tx.match.findMany({
        where,
        select: { bestOf: true, _count: { select: { results: true } } },
      });
      if (!matches.length) {
        throw new NotFoundException(
          `This tournament has no round ${dto.round} in the ${dto.bracket} bracket of stage ${stage}`,
        );
      }
      if (matches.some((m) => m._count.results > 0)) {
        throw new ConflictException(
          'A match of this round is played: its best-of can no longer change',
        );
      }
      await tx.match.updateMany({ where, data: { bestOf: dto.bestOf } });
      const entry = await tx.scoreAuditLog.create({
        data: {
          tournamentId,
          actorUserId: user.id,
          action: 'best_of_changed',
          oldValue: {
            bracket: dto.bracket,
            round: dto.round,
            bestOf: [...new Set(matches.map((m) => m.bestOf))],
          },
          newValue: {
            bracket: dto.bracket,
            round: dto.round,
            bestOf: dto.bestOf,
          },
        },
      });
      return entry.id;
    });
    this.events.publish(tournamentId, version, [{ type: 'bracket' }]);
    return this.bracket.get(tournamentId, user, stage);
  }
}
