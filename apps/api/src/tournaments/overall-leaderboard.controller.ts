import { Controller, Get, Query } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Public } from '../auth/roles.decorator.js';
import { LeaderboardQuery } from './dto/leaderboard.query.js';
import { LeaderboardService } from './leaderboard.service.js';

// Public: the ranking across every public tournament
@Controller('leaderboard')
export class OverallLeaderboardController {
  constructor(private readonly leaderboard: LeaderboardService) {}

  @Public()
  @Get()
  get(@Query() query: LeaderboardQuery, @CurrentUser() user?: AuthUser) {
    return this.leaderboard.overall(query, user);
  }
}
