import { Body, Controller, HttpCode, Param, Post } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { uuidParam } from '../common/uuid-param.pipe.js';
import { ImportParticipantsDto } from './dto/import-participants.dto.js';
import { ParticipantImportService } from './participant-import.service.js';

// Admins only, and only for the tournaments they own (checked by the service)
@Controller('tournaments/:id/import/participants')
@Roles('admin')
export class ParticipantImportController {
  constructor(private readonly imports: ParticipantImportService) {}

  /** Nothing is written: what would be created or updated, and every problem */
  @Post('preview')
  @HttpCode(200)
  preview(
    @Param('id', uuidParam()) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: ImportParticipantsDto,
  ) {
    return this.imports.preview(user, id, dto);
  }

  /** Imports the file checked by the preview, in one transaction */
  @Post()
  apply(
    @Param('id', uuidParam()) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: ImportParticipantsDto,
  ) {
    return this.imports.apply(user, id, dto);
  }
}
