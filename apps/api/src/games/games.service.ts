import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { slugify } from '../common/slug.js';
import { byText } from '../common/sort.js';
import { fieldException } from '../common/validation-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateGameStatDto, UpdateGameStatDto } from './dto/game-stat.dto.js';
import { CreateGameDto, UpdateGameDto } from './dto/game.dto.js';

const gameFields = {
  id: true,
  slug: true,
  name: true,
  description: true,
  kind: true,
  logoUrl: true,
  _count: { select: { tournaments: true } },
} as const;

const statFields = {
  id: true,
  name: true,
  type: true,
  scope: true,
  options: true,
  position: true,
  hidden: true,
  _count: { select: { values: true, questions: true } },
} as const;

type GameRow = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  kind: string;
  logoUrl: string | null;
  _count: { tournaments: number };
};

type StatRow = {
  id: string;
  name: string;
  type: string;
  scope: string;
  options: string[];
  position: number;
  hidden: boolean;
  _count: { values: number; questions: number };
};

const toGame = ({ _count, ...game }: GameRow) => ({
  ...game,
  tournaments: _count.tournaments,
});

// inUse: results record it or a Pick'em question asks about it, so it can
// only be hidden, and its type and scope are fixed
const toStat = ({ _count, ...stat }: StatRow) => ({
  ...stat,
  inUse: _count.values + _count.questions > 0,
});

const SAME_NAME = 'name is already used by another game';

/**
 * Games and the statistics recorded in their matches (ticket #74).
 * Tournaments still create a game from its name when it is new; this is
 * where an admin describes it and chooses its statistics.
 */
@Injectable()
export class GamesService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll() {
    const games = await this.prisma.game.findMany({
      select: {
        ...gameFields,
        _count: { select: { tournaments: true, stats: true } },
      },
    });
    return games.sort(byText((g) => g.name)).map(({ _count, ...game }) => ({
      ...game,
      tournaments: _count.tournaments,
      stats: _count.stats,
    }));
  }

  async findOne(id: string) {
    const game = await this.prisma.game.findUnique({
      where: { id },
      select: {
        ...gameFields,
        stats: { select: statFields, orderBy: { position: 'asc' } },
      },
    });
    if (!game) throw new NotFoundException(`No game with id ${id}`);
    const { stats, ...rest } = game;
    return { ...toGame(rest), stats: stats.map(toStat) };
  }

  async create(dto: CreateGameDto) {
    const slug = await this.freeSlug(dto.name);
    const game = await this.prisma.game.create({
      data: {
        slug,
        name: dto.name,
        description: dto.description || null,
        kind: dto.kind,
        logoUrl: dto.logoUrl || null,
        // Same defaults as a game created with a tournament
        participantKind: 'team',
        maxTeamSize: 5,
      },
      select: { id: true },
    });
    return this.findOne(game.id);
  }

  async update(id: string, dto: UpdateGameDto) {
    await this.getOrThrow(id);
    await this.prisma.game.update({
      where: { id },
      data: {
        // The slug follows the name: a tournament created with the new
        // name finds this game
        ...(dto.name !== undefined && {
          name: dto.name,
          slug: await this.freeSlug(dto.name, id),
        }),
        ...(dto.description !== undefined && {
          description: dto.description || null,
        }),
        ...(dto.kind !== undefined && { kind: dto.kind }),
        ...(dto.logoUrl !== undefined && { logoUrl: dto.logoUrl || null }),
      },
    });
    return this.findOne(id);
  }

  async remove(id: string) {
    const game = await this.getOrThrow(id);
    if (game._count.tournaments > 0) {
      throw new ConflictException(
        `This game has ${game._count.tournaments} tournament(s): a game with tournaments cannot be deleted`,
      );
    }
    // No tournament, so no result uses its statistics
    await this.prisma.$transaction([
      this.prisma.gameStat.deleteMany({ where: { gameId: id } }),
      this.prisma.game.delete({ where: { id } }),
    ]);
  }

  async addStat(gameId: string, dto: CreateGameStatDto) {
    await this.getOrThrow(gameId);
    await this.checkStatName(gameId, dto.name);
    const last = await this.prisma.gameStat.aggregate({
      where: { gameId },
      _max: { position: true },
    });
    await this.prisma.gameStat.create({
      data: {
        gameId,
        name: dto.name,
        type: dto.type,
        scope: dto.scope,
        options: optionsFor(dto.type, dto.options),
        position: (last._max.position ?? 0) + 1,
      },
    });
    return this.findOne(gameId);
  }

  async updateStat(gameId: string, statId: string, dto: UpdateGameStatDto) {
    const stat = await this.getStatOrThrow(gameId, statId);
    const { inUse } = toStat(stat);
    if (inUse && dto.type !== undefined && dto.type !== stat.type) {
      throw fieldException(
        'type',
        'type cannot change: results already use this statistic',
      );
    }
    if (inUse && dto.scope !== undefined && dto.scope !== stat.scope) {
      throw fieldException(
        'scope',
        'scope cannot change: results already use this statistic',
      );
    }
    if (dto.name !== undefined && dto.name !== stat.name) {
      await this.checkStatName(gameId, dto.name, statId);
    }
    const type = dto.type ?? stat.type;
    await this.prisma.gameStat.update({
      where: { id: statId },
      data: {
        name: dto.name,
        type: dto.type,
        scope: dto.scope,
        hidden: dto.hidden,
        // A choice keeps its options unless new ones are sent
        options:
          dto.options !== undefined || dto.type !== undefined
            ? optionsFor(
                type as CreateGameStatDto['type'],
                dto.options ?? stat.options,
              )
            : undefined,
      },
    });
    return this.findOne(gameId);
  }

  // Only a statistic no result uses: the others are hidden instead, so
  // past results keep their meaning
  async removeStat(gameId: string, statId: string) {
    const stat = await this.getStatOrThrow(gameId, statId);
    if (stat._count.values > 0) {
      throw new ConflictException(
        `${stat.name} is used by match results: hide it instead of deleting it`,
      );
    }
    if (stat._count.questions > 0) {
      throw new ConflictException(
        `${stat.name} is used by Pick'em questions: hide it instead of deleting it`,
      );
    }
    await this.prisma.gameStat.delete({ where: { id: statId } });
    return this.findOne(gameId);
  }

  private async getOrThrow(id: string) {
    const game = await this.prisma.game.findUnique({
      where: { id },
      select: gameFields,
    });
    if (!game) throw new NotFoundException(`No game with id ${id}`);
    return game;
  }

  private async getStatOrThrow(gameId: string, statId: string) {
    const stat = await this.prisma.gameStat.findFirst({
      where: { id: statId, gameId },
      select: statFields,
    });
    if (!stat) {
      throw new NotFoundException(`No statistic ${statId} in game ${gameId}`);
    }
    return stat;
  }

  private async checkStatName(gameId: string, name: string, exceptId?: string) {
    const same = await this.prisma.gameStat.findFirst({
      where: {
        gameId,
        name: { equals: name, mode: 'insensitive' },
        NOT: exceptId ? { id: exceptId } : undefined,
      },
      select: { id: true },
    });
    if (same) {
      throw fieldException(
        'name',
        'name is already used by another statistic of this game',
      );
    }
  }

  // Two games with the same name, whatever the case or accents, would be
  // the same game for tournaments: refuse it
  private async freeSlug(name: string, exceptId?: string) {
    const slug = slugify(name) || 'game';
    const taken = await this.prisma.game.findUnique({
      where: { slug },
      select: { id: true },
    });
    if (taken && taken.id !== exceptId) throw fieldException('name', SAME_NAME);
    return slug;
  }
}

// A choice needs values to pick from; the other types have none
export function optionsFor(type: string, options: string[] | undefined) {
  if (type !== 'choice') return [];
  const unique = [...new Set(options ?? [])];
  if (!unique.length) {
    throw fieldException(
      'options',
      'options must list at least one value for a choice',
    );
  }
  return unique;
}
