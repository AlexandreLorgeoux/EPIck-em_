import {
  CanActivate,
  ConflictException,
  ExecutionContext,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../prisma/prisma.service.js';

const ALLOW_WHEN_READ_ONLY = 'allowWhenReadOnly';
const READS = new Set(['GET', 'HEAD', 'OPTIONS']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Marks a route that still works on an imported tournament (the points of
// the predictions, copying it, deleting it)
export const AllowWhenReadOnly = () => SetMetadata(ALLOW_WHEN_READ_ONLY, true);

// An imported tournament is read-only (ticket #143): its entrants, bracket,
// schedule and results belong to the source. Every write under
// /tournaments/:id and /matches/:id is refused for it, unless the route says
// otherwise, so a new route is closed without anyone having to think of it.
// Global, and registered after RolesGuard: a visitor is refused first.
@Injectable()
export class ReadOnlyGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<{
      method: string;
      route?: { path?: string };
      params: Record<string, string>;
    }>();
    if (READS.has(request.method)) return true;
    const allowed = this.reflector.getAllAndOverride<boolean>(
      ALLOW_WHEN_READ_ONLY,
      [context.getHandler(), context.getClass()],
    );
    if (allowed) return true;

    const route = request.route?.path ?? '';
    const id = request.params.id;
    // A bad id is for the route's own validation to refuse
    if (!id || !UUID.test(id)) return true;
    const tournament = /^\/tournaments\/:id(\/|$)/.test(route)
      ? { id }
      : /^\/matches\/:id(\/|$)/.test(route)
        ? { stages: { some: { matches: { some: { id } } } } }
        : null;
    if (!tournament) return true;

    const found = await this.prisma.tournament.findFirst({
      where: { ...tournament, readOnly: true },
      select: { id: true },
    });
    if (found) {
      throw new ConflictException({
        statusCode: 409,
        error: 'Conflict',
        message:
          'This tournament was imported and is read-only: its entrants, bracket, schedule and results come from its source',
        code: 'read_only',
      });
    }
    return true;
  }
}
