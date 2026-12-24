import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { planOf, type PlannedStage } from './bracket-plan.js';

@Injectable()
export class BracketPlanService {
  constructor(private readonly prisma: PrismaService) {}

  // The stage plan of a tournament: its own stages once its bracket
  // exists, or those of the tournament it was copied from. `source` names
  // that other tournament, so the setup can say where the plan comes from.
  async get(tournamentId: string) {
    const tournament = await this.prisma.tournament.findUnique({
      where: { id: tournamentId },
      select: {
        id: true,
        duplicatedFrom: { select: { id: true, name: true } },
      },
    });
    if (!tournament) {
      throw new NotFoundException(`No tournament ${tournamentId}`);
    }
    const own = await this.stagesOf(tournament.id);
    if (own.length || !tournament.duplicatedFrom) {
      return { source: null, plan: planOf(own) };
    }
    const copied = await this.stagesOf(tournament.duplicatedFrom.id);
    return {
      source: copied.length ? tournament.duplicatedFrom : null,
      plan: planOf(copied),
    };
  }

  private async stagesOf(tournamentId: string): Promise<PlannedStage[]> {
    const rows = await this.prisma.stage.findMany({
      where: { tournamentId },
      orderBy: { position: 'asc' },
      select: {
        format: true,
        seedingMode: true,
        advanceCount: true,
        params: true,
        _count: { select: { pools: true } },
        // The best-of chosen at generation: rounds may change it later
        matches: {
          orderBy: [{ bracketRound: 'asc' }, { position: 'asc' }],
          take: 1,
          select: { bestOf: true },
        },
      },
    });
    return rows.map((row) => ({
      format: row.format,
      seedingMode: row.seedingMode,
      advanceCount: row.advanceCount,
      params: row.params,
      pools: row._count.pools,
      bestOf: row.matches[0]?.bestOf ?? 1,
    }));
  }
}
