import { Body, Controller, Param, Put } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { uuidParam } from '../common/uuid-param.pipe.js';
import { SetScheduleDto } from './dto/set-schedule.dto.js';
import { MatchScheduleService } from './match-schedule.service.js';

@Controller('matches/:id/schedule')
export class MatchScheduleController {
  constructor(private readonly schedule: MatchScheduleService) {}

  /** Sets or clears when a match starts, which is when its predictions lock */
  @Roles('admin')
  @Put()
  set(
    @Param('id', uuidParam()) id: string,
    @Body() dto: SetScheduleDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.schedule.set(id, dto, user);
  }
}
