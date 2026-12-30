import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { firstFreeSlug, slugify } from '../common/slug.js';
import { fieldException } from '../common/validation-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { sourceLink } from '../sources/source-link.js';
import { CreateTournamentDto } from './dto/create-tournament.dto.js';
import { DuplicateTournamentDto } from './dto/duplicate-tournament.dto.js';
import { ListTournamentsQuery } from './dto/list-tournaments.query.js';
import { UpdateTournamentDto } from './dto/update-tournament.dto.js';
import type { VenueModeValue } from './dto/tournament-details.js';
import { participantKindOf } from './participant-kind.js';
import {
  tournamentStatus,
  type MatchProgress,
  type TournamentStatus,
} from './tournament-status.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const withRelations = {
  game: { select: { id: true, name: true, participantKind: true } },
  owner: { select: { id: true, displayName: true } },
  source: { select: { kind: true } },
} as const;

type TournamentRow = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  rulesText: string | null;
  venueMode: VenueModeValue;
  venue: string | null;
  participantKind: 'team' | 'player' | null;
  teamMinStarters: number;
  teamMaxStarters: number;
  teamMaxSubstitutes: number;
  startsAt: Date | null;
  endsAt: Date | null;
  timezone: string;
  lifecycle: 'draft' | 'published' | 'archived';
  origin: 'internal' | 'imported';
  readOnly: boolean;
  externalRef: string | null;
  game: { id: string; name: string; participantKind: 'team' | 'player' };
  owner: { id: string; displayName: string };
  source: { kind: string } | null;
};

const toResponse = (row: TournamentRow, progress?: MatchProgress) => ({
  id: row.id,
  slug: row.slug,
  name: row.name,
  game: { id: row.game.id, name: row.game.name },
  description: row.description,
  rulesText: row.rulesText,
  venueMode: row.venueMode,
  venue: row.venue,
  participantKind: participantKindOf(row),
  teamMinStarters: row.teamMinStarters,
  teamMaxStarters: row.teamMaxStarters,
  teamMaxSubstitutes: row.teamMaxSubstitutes,
  startsAt: row.startsAt,
  endsAt: row.endsAt,
  timezone: row.timezone,
  status: tournamentStatus(row.lifecycle, progress),
  owner: row.owner,
  origin: row.origin,
  readOnly: row.readOnly,
  // Where an imported tournament comes from, named as text and linked
  source: row.source && sourceLink(row.source.kind, row.externalRef),
});

const NAME_MAX = 80;

// "Copie de Winter Cup", cut to the longest name a tournament may have
const copyName = (name: string) =>
  `Copie de ${name}`.slice(0, NAME_MAX).trimEnd();

const toDate = (value: string | null | undefined) =>
  value === undefined ? undefined : value === null ? null : new Date(value);

// "europe/paris" and "Europe/Paris" are the same zone: stored as written
// by the time zone database
const canonicalZone = (timeZone: string | undefined) =>
  timeZone &&
  new Intl.DateTimeFormat('en-US', { timeZone }).resolvedOptions().timeZone;

@Injectable()
export class TournamentsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateTournamentDto, owner: AuthUser) {
    const startsAt = toDate(dto.startsAt) ?? null;
    const endsAt = toDate(dto.endsAt) ?? null;
    this.assertDates(startsAt, endsAt);
    const venueMode = dto.venueMode ?? 'online';
    const venue = this.venueFor(venueMode, dto.venue ?? null);
    const minStarters = dto.teamMinStarters ?? 1;
    const maxStarters = dto.teamMaxStarters ?? minStarters;
    if (minStarters > maxStarters) {
      throw fieldException(
        'teamMinStarters',
        'teamMinStarters must be at most teamMaxStarters',
      );
    }
    const game = await this.findOrCreateGame(dto.game);
    const row = await this.prisma.tournament.create({
      data: {
        name: dto.name,
        slug: await this.freeSlug(dto.name),
        description: dto.description,
        rulesText: dto.rulesText || null,
        venueMode,
        venue,
        // Stored even when it is the game's: the game may change later
        participantKind: dto.participantKind ?? game.participantKind,
        teamMinStarters: minStarters,
        teamMaxStarters: maxStarters,
        teamMaxSubstitutes: dto.teamMaxSubstitutes,
        timezone: canonicalZone(dto.timezone),
        startsAt,
        endsAt,
        gameId: game.id,
        ownerUserId: owner.id,
      },
      include: withRelations,
    });
    return toResponse(row);
  }

  // A new draft with the settings and the points of a tournament the admin
  // owns, for its next edition. Dates, participants, invitations, results,
  // predictions and the audit log stay with the source, which is only
  // read; the stages are planned again from it when the copy's bracket is
  // set up (BracketService.plan).
  async duplicate(id: string, dto: DuplicateTournamentDto, actor: AuthUser) {
    const source = await this.prisma.tournament.findUnique({
      where: { id },
      include: { scoringConfig: true },
    });
    if (!source) throw new NotFoundException(`No tournament ${id}`);
    if (source.ownerUserId !== actor.id) {
      throw new ForbiddenException(
        'Only the owner of this tournament can duplicate it',
      );
    }
    const name = dto.name ?? copyName(source.name);
    const scoring = source.scoringConfig;
    const row = await this.prisma.tournament.create({
      data: {
        name,
        slug: await this.freeSlug(name),
        gameId: source.gameId,
        ownerUserId: actor.id,
        description: source.description,
        rulesText: source.rulesText,
        visibility: source.visibility,
        venueMode: source.venueMode,
        venue: source.venue,
        capacity: source.capacity,
        registrationMode: source.registrationMode,
        teamMinStarters: source.teamMinStarters,
        teamMaxStarters: source.teamMaxStarters,
        teamMaxSubstitutes: source.teamMaxSubstitutes,
        participantKind: source.participantKind,
        timezone: source.timezone,
        duplicatedFromId: source.id,
        scoringConfig: scoring
          ? {
              create: {
                pointsCorrectPick: scoring.pointsCorrectPick,
                exactScoreBonus: scoring.exactScoreBonus,
                roundIncrement: scoring.roundIncrement,
                updatedById: actor.id,
              },
            }
          : undefined,
      },
      include: withRelations,
    });
    return toResponse(row);
  }

  // Drafts are only listed for admins
  async findAll(query: ListTournamentsQuery, user?: AuthUser) {
    const rows = await this.prisma.tournament.findMany({
      where: user?.role === 'admin' ? {} : { lifecycle: { not: 'draft' } },
      include: withRelations,
      orderBy: [{ startsAt: { sort: 'asc', nulls: 'last' } }, { name: 'asc' }],
    });
    const progress = await this.matchProgress(rows.map((r) => r.id));
    return rows
      .map((row) => toResponse(row, progress.get(row.id)))
      .filter((t) => !query.status || t.status === query.status);
  }

  // By id or by slug (the public page uses the slug). A draft is not found
  // for anyone but admins, so its existence is not revealed.
  async findOne(idOrSlug: string, user?: AuthUser) {
    const row = await this.prisma.tournament.findUnique({
      where: UUID.test(idOrSlug) ? { id: idOrSlug } : { slug: idOrSlug },
      include: withRelations,
    });
    if (!row || (row.lifecycle === 'draft' && user?.role !== 'admin')) {
      throw new NotFoundException(`No tournament ${idOrSlug}`);
    }
    const progress = await this.matchProgress([row.id]);
    return toResponse(row, progress.get(row.id));
  }

  async update(id: string, dto: UpdateTournamentDto) {
    const current = await this.getDraft(id, 'edited');
    const startsAt = toDate(dto.startsAt);
    const endsAt = toDate(dto.endsAt);
    this.assertDates(
      startsAt === undefined ? current.startsAt : startsAt,
      endsAt === undefined ? current.endsAt : endsAt,
    );
    const venueMode = dto.venueMode ?? current.venueMode;
    const venue = this.venueFor(
      venueMode,
      dto.venue === undefined ? current.venue : dto.venue,
    );
    if (
      dto.participantKind &&
      dto.participantKind !== (await this.participantKind(current)) &&
      (await this.prisma.registration.count({ where: { tournamentId: id } }))
    ) {
      throw fieldException(
        'participantKind',
        'participantKind cannot change once someone is registered',
      );
    }
    const renamed = dto.name !== undefined && dto.name !== current.name;
    const row = await this.prisma.tournament.update({
      where: { id },
      data: {
        name: dto.name,
        // A draft is not public yet: its URL can follow the new name
        slug: renamed ? await this.freeSlug(dto.name!, id) : undefined,
        description: dto.description,
        rulesText: dto.rulesText === '' ? null : dto.rulesText,
        venueMode: dto.venueMode,
        venue,
        participantKind: dto.participantKind,
        timezone: canonicalZone(dto.timezone),
        startsAt,
        endsAt,
        gameId: dto.game
          ? (await this.findOrCreateGame(dto.game)).id
          : undefined,
      },
      include: withRelations,
    });
    return toResponse(row);
  }

  // Makes a draft public and opens its registration. The bracket comes
  // later: the tournament only starts once it is generated.
  async publish(id: string) {
    const current = await this.getDraft(id, 'published');
    if (current.lifecycle === 'published') {
      throw new ConflictException('This tournament is already published');
    }
    const row = await this.prisma.tournament.update({
      where: { id },
      data: { lifecycle: 'published' },
      include: withRelations,
    });
    return toResponse(row);
  }

  async remove(id: string) {
    await this.getDraft(id, 'deleted');
    // A draft has no results or predictions yet, only its setup to remove
    // with it
    await this.prisma.$transaction([
      this.prisma.scoringConfig.deleteMany({ where: { tournamentId: id } }),
      this.prisma.matchSlot.deleteMany({
        where: { match: { stage: { tournamentId: id } } },
      }),
      this.prisma.match.deleteMany({ where: { stage: { tournamentId: id } } }),
      this.prisma.tournamentInvite.deleteMany({ where: { tournamentId: id } }),
      this.prisma.registration.deleteMany({ where: { tournamentId: id } }),
      this.prisma.stage.deleteMany({ where: { tournamentId: id } }),
      this.prisma.tournament.delete({ where: { id } }),
    ]);
  }

  // The tournament, if it has not started: a draft, or published and open
  // for registration. Editing, deleting, changing the teams and generating
  // the bracket are only allowed then.
  async getDraft(id: string, action: string) {
    const row = await this.prisma.tournament.findUnique({ where: { id } });
    if (!row) throw new NotFoundException(`No tournament ${id}`);
    const progress = await this.matchProgress([id]);
    const status: TournamentStatus = tournamentStatus(
      row.lifecycle,
      progress.get(id),
    );
    if (status !== 'draft' && status !== 'published') {
      throw new ConflictException(
        `This tournament is ${status}: only a draft tournament can be ${action}`,
      );
    }
    return row;
  }

  private assertDates(startsAt: Date | null, endsAt: Date | null) {
    if (startsAt && endsAt && endsAt < startsAt) {
      throw fieldException('endsAt', 'endsAt must be after startsAt');
    }
  }

  private async participantKind(row: {
    participantKind: 'team' | 'player' | null;
    gameId: string;
  }) {
    if (row.participantKind) return row.participantKind;
    const game = await this.prisma.game.findUniqueOrThrow({
      where: { id: row.gameId },
    });
    return game.participantKind;
  }

  // On site or mixed needs a venue; online has none
  private venueFor(mode: VenueModeValue, venue: string | null) {
    if (mode === 'online') return null;
    if (!venue) {
      throw fieldException(
        'venue',
        'venue is required for an onsite or mixed tournament',
      );
    }
    return venue;
  }

  // Games are named by organizers: the same name, whatever its case or
  // accents, is the same game
  private findOrCreateGame(name: string) {
    const slug = slugify(name) || 'game';
    return this.prisma.game.upsert({
      where: { slug },
      update: {},
      // Team game by default; game rules get their own screen later
      create: { slug, name, participantKind: 'team', maxTeamSize: 5 },
    });
  }

  async freeSlug(name: string, exceptId?: string) {
    const base = slugify(name) || 'tournament';
    const taken = await this.prisma.tournament.findMany({
      where: {
        slug: { startsWith: base },
        NOT: exceptId ? { id: exceptId } : undefined,
      },
      select: { slug: true },
    });
    return firstFreeSlug(
      base,
      taken.map((t) => t.slug),
    );
  }

  // Matches played and in total per tournament, from the derived bracket.
  // A grand final reset that is not needed counts as done. A Swiss stage
  // counts the matches of the rounds not paired yet: half the teams play
  // in each round. An FFA stage counts its lobbies, planned when it starts.
  private async matchProgress(ids: string[]) {
    const progress = new Map<string, MatchProgress>();
    if (!ids.length) return progress;
    const rows = await this.prisma.$queryRaw<
      { tournament_id: string; total: bigint; decided: bigint }[]
    >`
      SELECT tournament_id, sum(total)::bigint AS total,
             sum(decided)::bigint AS decided
      FROM (
        SELECT s.tournament_id,
               CASE WHEN s.format = 'swiss'
                 THEN (s.params->>'rounds')::int * (
                   SELECT count(*) / 2 FROM pool_member pm
                   JOIN pool p ON p.id = pm.pool_id
                   WHERE p.stage_id = s.id)
                 WHEN s.format = 'ffa' THEN (s.params->>'lobbies')::int
                 ELSE count(m.id)
               END AS total,
               count(o.match_id) FILTER (WHERE o.state IN ('decided', 'skipped')) AS decided
        FROM stage s
        JOIN match m ON m.stage_id = s.id
        LEFT JOIN match_outcome o ON o.match_id = m.id
        WHERE s.tournament_id = ANY(${ids}::uuid[])
        GROUP BY s.id
      ) per_stage
      GROUP BY tournament_id`;
    for (const row of rows) {
      progress.set(row.tournament_id, {
        total: Number(row.total),
        decided: Number(row.decided),
      });
    }
    return progress;
  }
}
