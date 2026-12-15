import { ConflictException, Injectable } from '@nestjs/common';
import { fieldException } from '../common/validation-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BecomePlayerDto } from './dto/become-player.dto.js';

@Injectable()
export class PlayerSpaceService {
  constructor(private readonly prisma: PrismaService) {}

  // Everything that concerns the user as a player, or `player: null` for a
  // spectator: the page explains how to become one instead of failing
  async get(userId: string) {
    const player = await this.prisma.player.findFirst({
      where: { userId },
      orderBy: { id: 'asc' },
    });
    if (!player) {
      return {
        player: null,
        teams: [],
        requests: [],
        invitations: [],
        registrations: [],
      };
    }

    const memberships = await this.prisma.teamMember.findMany({
      where: { playerId: player.id, leftOn: null },
      include: { team: true },
      orderBy: { joinedOn: 'desc' },
    });
    const teamIds = memberships.map((m) => m.teamId);
    // Tournaments that invited this player, or a team they lead, and wait
    // for them to register
    const invitations = await this.prisma.tournamentInvite.findMany({
      where: {
        usedAt: null,
        revokedAt: null,
        tournament: { lifecycle: 'published' },
        OR: [{ playerId: player.id }, { team: { captainPlayerId: player.id } }],
      },
      include: {
        tournament: { select: { id: true, name: true, slug: true } },
        team: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    // Answers stay, so the player sees them; a request taken back does not
    const requests = await this.prisma.teamJoinRequest.findMany({
      where: { playerId: player.id, status: { not: 'cancelled' } },
      include: { team: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    const registrations = await this.prisma.registration.findMany({
      where: {
        OR: [{ playerId: player.id }, { teamId: { in: teamIds } }],
      },
      include: {
        tournament: { select: { id: true, name: true, slug: true } },
        team: { select: { id: true, name: true } },
      },
      orderBy: { id: 'desc' },
    });

    return {
      player: { id: player.id, handle: player.handle },
      teams: memberships.map(({ team, isSubstitute, role, joinedOn }) => ({
        id: team.id,
        name: team.name,
        tag: team.tag,
        isCaptain: team.captainPlayerId === player.id,
        isSubstitute,
        role,
        joinedOn,
      })),
      invitations: invitations.map((i) => ({
        id: i.id,
        tournament: i.tournament,
        // Null when the player is invited alone
        team: i.team,
      })),
      requests: requests.map((r) => ({
        id: r.id,
        status: r.status,
        team: r.team,
        createdAt: r.createdAt,
        decidedAt: r.decidedAt,
      })),
      registrations: registrations.map((r) => ({
        id: r.id,
        status: r.status,
        tournament: r.tournament,
        // Null when the player entered alone
        team: r.team,
      })),
    };
  }

  // A spectator becomes a player. An admin keeps the admin profile in use: the
  // player profile is added to it, never swapped for it.
  async become(userId: string, dto: BecomePlayerDto) {
    await this.prisma.$transaction(async (tx) => {
      // One at a time, so two requests cannot both take the same handle
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('player-handle'))`;

      if (await tx.player.findFirst({ where: { userId } })) {
        throw new ConflictException('You already have a player profile');
      }
      const taken = await tx.player.findFirst({
        where: { handle: { equals: dto.handle, mode: 'insensitive' } },
      });
      if (taken) {
        throw fieldException('handle', 'handle is already taken');
      }

      await tx.player.create({ data: { handle: dto.handle, userId } });
      // The linked player enables the profile for good. A spectator moves to
      // it; an admin stays on the admin profile in use.
      await tx.user.update({
        where: { id: userId },
        data: { playerProfile: true },
      });
      await tx.user.updateMany({
        where: { id: userId, role: 'user' },
        data: { role: 'player' },
      });
    });
    return this.get(userId);
  }
}
