import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { ImportEventDto, SearchSourceDto } from './dto/source-import.dto.js';
import { SourceImportService } from './source-import.service.js';

// Admins only: importing creates a tournament that belongs to them
@Controller('import/sources')
@Roles('admin')
export class SourceImportController {
  constructor(private readonly imports: SourceImportService) {}

  /** The sources this server can import from, and whether it can reach them */
  @Get()
  list() {
    return this.imports.sources();
  }

  /** Looks a tournament up by its link or its name, with its events */
  @Post(':source/search')
  @HttpCode(200)
  search(@Param('source') source: string, @Body() dto: SearchSourceDto) {
    return this.imports.search(source, dto);
  }

  /** Imports one event as a read-only tournament */
  @Post(':source/events')
  importEvent(
    @Param('source') source: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: ImportEventDto,
  ) {
    return this.imports.importEvent(user, source, dto);
  }
}
