import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Public, Roles } from '../auth/roles.decorator.js';
import { uuidParam } from '../common/uuid-param.pipe.js';
import { BracketPlanService } from './bracket-plan.service.js';
import { BracketService } from './bracket.service.js';
import { BracketQuery } from './dto/bracket.query.js';
import { GenerateBracketDto } from './dto/generate-bracket.dto.js';
import { SetBestOfDto } from './dto/set-best-of.dto.js';
import { RoundBestOfService } from './round-best-of.service.js';
import { SwissRoundsService } from './swiss-rounds.service.js';

@Controller('tournaments/:id/bracket')
export class BracketController {
  constructor(
    private readonly bracket: BracketService,
    private readonly plans: BracketPlanService,
    private readonly bestOf: RoundBestOfService,
    private readonly swiss: SwissRoundsService,
  ) {}

  /** One stage: ?stage=2 for the second, the one being played by default */
  @Public()
  @Get()
  get(
    @Param('id', uuidParam()) id: string,
    @Query() query: BracketQuery,
    @CurrentUser() user?: AuthUser,
  ) {
    return this.bracket.get(id, user, query.stage);
  }

  /**
   * The stage settings to start from: this tournament's, or those of the
   * one it was copied from
   */
  @Roles('admin')
  @Get('plan')
  plan(@Param('id', uuidParam()) id: string) {
    return this.plans.get(id);
  }

  /** Generates the bracket and starts the tournament */
  @Roles('admin')
  @Post()
  generate(
    @Param('id', uuidParam()) id: string,
    @Body() dto: GenerateBracketDto,
  ) {
    return this.bracket.generate(id, dto);
  }

  /** BO1, BO3 or BO5 for every match of a round, until it is played */
  @Roles('admin')
  @Put('best-of')
  setBestOf(
    @Param('id', uuidParam()) id: string,
    @Body() dto: SetBestOfDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.bestOf.set(id, dto, user);
  }

  /** Swiss: pairs the next round once the current one is played */
  @Roles('admin')
  @Post('rounds')
  nextRound(
    @Param('id', uuidParam()) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.swiss.next(id, user);
  }
}
