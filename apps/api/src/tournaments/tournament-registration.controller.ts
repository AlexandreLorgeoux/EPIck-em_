import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Public, Roles } from '../auth/roles.decorator.js';
import { uuidParam } from '../common/uuid-param.pipe.js';
import { DecideRegistrationDto } from './dto/decide-registration.dto.js';
import { InviteParticipantDto } from './dto/invite-participant.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { UpdateRegistrationSettingsDto } from './dto/update-registration-settings.dto.js';
import { TournamentRegistrationService } from './tournament-registration.service.js';

// Registration of teams and players. The rules for the public and for a
// captain apply to any signed-in user; deciding and inviting are for admins.
@Controller('tournaments/:id')
export class TournamentRegistrationController {
  constructor(private readonly registration: TournamentRegistrationService) {}

  /** The registration rules, the counts and whether it is open */
  @Public()
  @Get('registration')
  summary(
    @Param('id', uuidParam()) id: string,
    @CurrentUser() user?: AuthUser,
  ) {
    return this.registration.summary(id, user);
  }

  /** Sets the places, the access, the validation and the team size */
  @Roles('admin')
  @Put('registration')
  updateSettings(
    @Param('id', uuidParam()) id: string,
    @Body() dto: UpdateRegistrationSettingsDto,
  ) {
    return this.registration.updateSettings(id, dto);
  }

  /** What the signed-in user can register, and their entries */
  @Get('registration/me')
  mine(@Param('id', uuidParam()) id: string, @CurrentUser() user: AuthUser) {
    return this.registration.mine(user.id, id, user);
  }

  /** Registers a team (its captain) or a player (solo tournament) */
  @Post('registrations')
  register(
    @Param('id', uuidParam()) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: RegisterDto,
  ) {
    return this.registration.register(user.id, id, dto);
  }

  /** Withdraws an entry; the waiting list moves up */
  @Delete('registrations/:registrationId')
  @HttpCode(204)
  withdraw(
    @Param('id', uuidParam()) id: string,
    @Param('registrationId', uuidParam('registrationId'))
    registrationId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.registration.withdraw(user.id, id, registrationId);
  }

  /** Every entry of the tournament, with its status */
  @Roles('admin')
  @Get('registrations')
  list(@Param('id', uuidParam()) id: string) {
    return this.registration.list(id);
  }

  /** Accepts or refuses a pending entry, logged in the audit log */
  @Roles('admin')
  @Patch('registrations/:registrationId')
  decide(
    @Param('id', uuidParam()) id: string,
    @Param('registrationId', uuidParam('registrationId'))
    registrationId: string,
    @Body() dto: DecideRegistrationDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.registration.decide(id, registrationId, dto, user);
  }

  /** The invitations of an invite-only tournament */
  @Roles('admin')
  @Get('invites')
  invites(@Param('id', uuidParam()) id: string) {
    return this.registration.invites(id);
  }

  /** Invites a team or a player, or makes a single-use link */
  @Roles('admin')
  @Post('invites')
  invite(
    @Param('id', uuidParam()) id: string,
    @Body() dto: InviteParticipantDto,
  ) {
    return this.registration.invite(id, dto);
  }

  /** Revokes an unused invitation */
  @Roles('admin')
  @Delete('invites/:inviteId')
  revokeInvite(
    @Param('id', uuidParam()) id: string,
    @Param('inviteId', uuidParam('inviteId')) inviteId: string,
  ) {
    return this.registration.revokeInvite(id, inviteId);
  }
}
