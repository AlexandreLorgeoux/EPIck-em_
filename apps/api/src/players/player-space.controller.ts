import { Body, Controller, Get, Post } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { BecomePlayerDto } from './dto/become-player.dto.js';
import { PlayerSpaceService } from './player-space.service.js';

// The signed-in user's own player space, whatever their role: no @Roles, and
// the global guard refuses anonymous visitors
@Controller('me/player')
export class PlayerSpaceController {
  constructor(private readonly space: PlayerSpaceService) {}

  /** The signed-in user's player profile, teams and registrations */
  @Get()
  get(@CurrentUser() user: AuthUser) {
    return this.space.get(user.id);
  }

  /** Creates the player profile of the signed-in user */
  @Post()
  become(@CurrentUser() user: AuthUser, @Body() dto: BecomePlayerDto) {
    return this.space.become(user.id, dto);
  }
}
