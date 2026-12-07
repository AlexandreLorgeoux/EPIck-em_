import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { fieldException } from '../common/validation-errors.js';
import { placementErrors } from '../engine/ffa.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BracketRecomputeService } from './bracket-recompute.service.js';
import { BracketService } from './bracket.service.js';
import { RecordPlacementsDto } from './dto/record-placements.dto.js';
import { TournamentEventsService } from './tournament-events.service.js';

const teamName = { team: { select: { name: true } } } as const;

@Injectable()
export class MatchPlacementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly recompute: BracketRecomputeService,
    private readonly bracket: BracketService,
    private readonly events: TournamentEventsService,
  ) {}

  /**
   * Saves the placements of an FFA lobby, as a new result version: the
   * earlier ones stay, append-only, and a correction needs a reason. The
   * standings and predictions follow in the same transaction. Returns the
   * updated bracket.
   */
  async record(matchId: string, dto: RecordPlacementsDto, user: AuthUser) {
    const match = await this.prisma.match.findUnique({
      where: { id: matchId },
      select: {
        stage: { select: { tournamentId: true, format: true, position: true } },
      },
    });
    if (!match) throw new NotFoundException(`No match ${matchId}`);
    const { tournamentId, format, position } = match.stage;
    if (format !== 'ffa') {
      throw new ConflictException(
        'This match is a duel: enter its score with POST /matches/:id/result',
      );
    }

    const version = await this.prisma.$transaction(async (tx) => {
      // Read under the lock, so the checks still hold when the result is saved
      await this.recompute.lock(tx, tournamentId);
      const current = await tx.match.findUniqueOrThrow({
        where: { id: matchId },
        select: {
          label: true,
          results: {
            orderBy: { version: 'desc' },
            take: 1,
            select: {
              id: true,
              version: true,
              rounds: {
                select: {
                  scores: {
                    orderBy: { slotPosition: 'asc' },
                    select: { placement: true },
                  },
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
      if (dto.placements.length !== current.slots.length) {
        throw fieldException(
          'placements',
          `${current.label} has ${current.slots.length} teams: give the place of each one`,
        );
      }
      // Each wrong place next to its team: "placements.2"
      const errors = placementErrors(dto.placements);
      if (errors.size) {
        const byField = Object.fromEntries(
          [...errors].map(([i, message]) => [`placements.${i}`, [message]]),
        );
        throw new BadRequestException({
          statusCode: 400,
          error: 'Bad Request',
          message: Object.values(byField).flat(),
          errors: byField,
        });
      }
      const previous = current.results[0];
      if (previous && !dto.reason) {
        throw fieldException(
          'reason',
          `reason is required to correct ${current.label}: say why the result changes`,
        );
      }
      if (current.slots.some((s) => s.assignment?.state !== 'assigned')) {
        throw new ConflictException(
          `${current.label} cannot be played yet: its teams are not known`,
        );
      }

      // The placements are one round: the lobby is one game. The score
      // column has nothing to say in an FFA, so it stays 0.
      await tx.matchResult.create({
        data: {
          matchId,
          version: (previous?.version ?? 0) + 1,
          supersedesId: previous?.id,
          reason: dto.reason,
          outcomeKind: 'played',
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
                create: dto.placements.map((placement, i) => ({
                  slotPosition: i + 1,
                  score: 0,
                  placement,
                })),
              },
            },
          },
        },
      });
      const teams = (names: ({ team: { name: string } | null } | null)[]) =>
        names.map((r) => r?.team?.name ?? null);
      const entry = await tx.scoreAuditLog.create({
        data: {
          tournamentId,
          matchId,
          actorUserId: user.id,
          action: previous ? 'result_corrected' : 'result_recorded',
          oldValue: previous
            ? {
                version: previous.version,
                placements: previous.rounds[0]?.scores.map((s) => s.placement),
                teams: teams(previous.entrants.map((e) => e.registration)),
              }
            : undefined,
          newValue: {
            version: (previous?.version ?? 0) + 1,
            placements: dto.placements,
            teams: teams(
              current.slots.map((s) => s.assignment?.registration ?? null),
            ),
          },
          reason: dto.reason,
        },
      });
      await this.recompute.recompute(tx, tournamentId);
      return entry.id;
    });
    this.events.publish(tournamentId, version, [
      { type: 'match-result', data: { matchId } },
      { type: 'bracket' },
      { type: 'leaderboard' },
    ]);
    return this.bracket.get(tournamentId, user, position);
  }
}
