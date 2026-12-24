import { Body, Controller, HttpCode, Param, Post } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { uuidParam } from '../common/uuid-param.pipe.js';
import { ImportResultsDto } from './dto/import-results.dto.js';
import { ResultImportService } from './result-import.service.js';

// Admins only, and only for the tournaments they own (checked by the service)
@Controller('tournaments/:id/import/results')
@Roles('admin')
export class ResultImportController {
  constructor(private readonly imports: ResultImportService) {}

  /** Nothing is kept: each change as it would be made, and every problem */
  @Post('preview')
  @HttpCode(200)
  preview(
    @Param('id', uuidParam()) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: ImportResultsDto,
  ) {
    return this.imports.preview(user, id, dto);
  }

  /** Enters the results of the file checked by the preview */
  @Post()
  apply(
    @Param('id', uuidParam()) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: ImportResultsDto,
  ) {
    return this.imports.apply(user, id, dto);
  }
}
