import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { uuidParam } from '../common/uuid-param.pipe.js';
import { CreateInviteDto } from './dto/create-invite.dto.js';
import { CreateTeamDto } from './dto/create-team.dto.js';
import { DecideRequestDto } from './dto/decide-request.dto.js';
import { HandOverDto } from './dto/hand-over.dto.js';
import { RequestJoinDto } from './dto/request-join.dto.js';
import { UpdateRosterMemberDto } from './dto/update-roster-member.dto.js';
import { TeamRosterService } from './team-roster.service.js';

// A player's own team, whatever the profile in use: no @Roles, and the
// global guard refuses anonymous visitors. The service checks that the user
// has a player profile, and that the captain is the one who manages.
@Controller()
export class TeamRosterController {
  constructor(private readonly roster: TeamRosterService) {}

  /** Creates a team led by the signed-in player */
  @Post('me/teams')
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateTeamDto) {
    return this.roster.create(user.id, dto);
  }

  /** Finds teams to ask to join */
  @Get('me/team-search')
  search(@CurrentUser() user: AuthUser, @Query('search') search?: string) {
    return this.roster.search(user.id, search?.trim() ?? '');
  }

  /** A team of the signed-in player, with its roster */
  @Get('me/teams/:id')
  get(@CurrentUser() user: AuthUser, @Param('id', uuidParam()) id: string) {
    return this.roster.get(user.id, id);
  }

  /** Marks a member as starter or substitute, or sets their role */
  @Patch('me/teams/:id/members/:playerId')
  updateMember(
    @CurrentUser() user: AuthUser,
    @Param('id', uuidParam()) id: string,
    @Param('playerId', uuidParam('playerId')) playerId: string,
    @Body() dto: UpdateRosterMemberDto,
  ) {
    return this.roster.updateMember(user.id, id, playerId, dto);
  }

  /** Removes a member (captain only) */
  @Delete('me/teams/:id/members/:playerId')
  removeMember(
    @CurrentUser() user: AuthUser,
    @Param('id', uuidParam()) id: string,
    @Param('playerId', uuidParam('playerId')) playerId: string,
  ) {
    return this.roster.removeMember(user.id, id, playerId);
  }

  /** Leaves the team */
  @Post('me/teams/:id/leave')
  @HttpCode(204)
  leave(@CurrentUser() user: AuthUser, @Param('id', uuidParam()) id: string) {
    return this.roster.leave(user.id, id);
  }

  /** Hands the captain role to another member */
  @Post('me/teams/:id/captain')
  @HttpCode(200)
  handOver(
    @CurrentUser() user: AuthUser,
    @Param('id', uuidParam()) id: string,
    @Body() dto: HandOverDto,
  ) {
    return this.roster.handOver(user.id, id, dto.playerId);
  }

  /** Makes an invitation link to join the team */
  @Post('me/teams/:id/invites')
  createInvite(
    @CurrentUser() user: AuthUser,
    @Param('id', uuidParam()) id: string,
    @Body() dto: CreateInviteDto,
  ) {
    return this.roster.createInvite(user.id, id, dto);
  }

  /** Revokes an invitation link */
  @Delete('me/teams/:id/invites/:inviteId')
  revokeInvite(
    @CurrentUser() user: AuthUser,
    @Param('id', uuidParam()) id: string,
    @Param('inviteId', uuidParam('inviteId')) inviteId: string,
  ) {
    return this.roster.revokeInvite(user.id, id, inviteId);
  }

  /** Accepts or refuses a join request */
  @Patch('me/teams/:id/requests/:requestId')
  decideRequest(
    @CurrentUser() user: AuthUser,
    @Param('id', uuidParam()) id: string,
    @Param('requestId', uuidParam('requestId')) requestId: string,
    @Body() dto: DecideRequestDto,
  ) {
    return this.roster.decideRequest(user.id, id, requestId, dto);
  }

  /** Asks to join a team */
  @Post('me/join-requests')
  @HttpCode(204)
  requestJoin(@CurrentUser() user: AuthUser, @Body() dto: RequestJoinDto) {
    return this.roster.requestJoin(user.id, dto.teamId);
  }

  /** Cancels a join request */
  @Delete('me/join-requests/:requestId')
  @HttpCode(204)
  cancelRequest(
    @CurrentUser() user: AuthUser,
    @Param('requestId', uuidParam('requestId')) requestId: string,
  ) {
    return this.roster.cancelRequest(user.id, requestId);
  }

  /** The team an invitation link leads to */
  @Get('team-invites/:token')
  previewInvite(@Param('token') token: string) {
    return this.roster.previewInvite(token);
  }

  /** Joins the team of an invitation link */
  @Post('team-invites/:token/accept')
  @HttpCode(200)
  acceptInvite(@CurrentUser() user: AuthUser, @Param('token') token: string) {
    return this.roster.acceptInvite(user.id, token);
  }
}
