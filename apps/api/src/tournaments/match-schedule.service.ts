import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { fieldException } from '../common/validation-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BracketRecomputeService } from './bracket-recompute.service.js';
import { BracketService } from './bracket.service.js';
import { SetScheduleDto } from './dto/set-schedule.dto.js';
import { TournamentEventsService } from './tournament-events.service.js';

@Injectable()
export class MatchScheduleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly recompute: BracketRecomputeService,
    private readonly bracket: BracketService,
    private readonly events: TournamentEventsService,
  ) {}

  /**
   * Sets or clears the start of a match. Predictions lock at that time, by
   * the server clock, so a time already passed never changes: that would
   * reopen locked predictions. Returns the updated bracket.
   */
  async set(matchId: string, dto: SetScheduleDto, user: AuthUser) {
    const scheduledAt = dto.scheduledAt ? new Date(dto.scheduledAt) : null;
    const match = await this.prisma.match.findUnique({
      where: { id: matchId },
      select: { stage: { select: { tournamentId: true, position: true } } },
    });
    if (!match) throw new NotFoundException(`No match ${matchId}`);
    const { tournamentId, position } = match.stage;

    const version = await this.prisma.$transaction(async (tx) => {
      // Read under the lock, so a result cannot land between check and save
      await this.recompute.lock(tx, tournamentId);
      const current = await tx.match.findUniqueOrThrow({
        where: { id: matchId },
        select: {
          label: true,
          scheduledAt: true,
          _count: { select: { results: true } },
          slots: { select: { assignment: { select: { state: true } } } },
        },
      });
      // The server's clock, never the client's
      const now = new Date();
      if (current.slots.some((s) => s.assignment?.state === 'bye')) {
        throw new ConflictException(
          `${current.label} has a bye: it is not played, so it has no start time`,
        );
      }
      if (current._count.results > 0) {
        throw new ConflictException(
          `${current.label} is played: its start time can no longer change`,
        );
      }
      if (current.scheduledAt && current.scheduledAt <= now) {
        throw new ConflictException(
          `${current.label} has started: its start time can no longer change`,
        );
      }
      if (scheduledAt && scheduledAt <= now) {
        throw fieldException(
          'scheduledAt',
          'scheduledAt must be in the future: predictions lock at that time',
        );
      }

      await tx.match.update({ where: { id: matchId }, data: { scheduledAt } });
      const entry = await tx.scoreAuditLog.create({
        data: {
          tournamentId,
          matchId,
          actorUserId: user.id,
          action: 'schedule_changed',
          oldValue: { scheduledAt: current.scheduledAt?.toISOString() ?? null },
          newValue: { scheduledAt: scheduledAt?.toISOString() ?? null },
        },
      });
      return entry.id;
    });
    // Open pages read the bracket again: the time and the lock changed
    this.events.publish(tournamentId, version, [{ type: 'bracket' }]);
    return this.bracket.get(tournamentId, user, position);
  }
}
