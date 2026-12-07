import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { Roles } from '../auth/roles.decorator.js';
import { uuidParam } from '../common/uuid-param.pipe.js';
import { CreateGameStatDto, UpdateGameStatDto } from './dto/game-stat.dto.js';
import { CreateGameDto, UpdateGameDto } from './dto/game.dto.js';
import { GamesService } from './games.service.js';

@Controller('games')
@Roles('admin')
export class GamesController {
  constructor(private readonly games: GamesService) {}

  @Get()
  findAll() {
    return this.games.findAll();
  }

  @Post()
  create(@Body() dto: CreateGameDto) {
    return this.games.create(dto);
  }

  @Get(':id')
  findOne(@Param('id', uuidParam()) id: string) {
    return this.games.findOne(id);
  }

  @Patch(':id')
  update(@Param('id', uuidParam()) id: string, @Body() dto: UpdateGameDto) {
    return this.games.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', uuidParam()) id: string) {
    return this.games.remove(id);
  }

  @Post(':id/stats')
  addStat(
    @Param('id', uuidParam()) id: string,
    @Body() dto: CreateGameStatDto,
  ) {
    return this.games.addStat(id, dto);
  }

  @Patch(':id/stats/:statId')
  updateStat(
    @Param('id', uuidParam()) id: string,
    @Param('statId', uuidParam('statId')) statId: string,
    @Body() dto: UpdateGameStatDto,
  ) {
    return this.games.updateStat(id, statId, dto);
  }

  @Delete(':id/stats/:statId')
  removeStat(
    @Param('id', uuidParam()) id: string,
    @Param('statId', uuidParam('statId')) statId: string,
  ) {
    return this.games.removeStat(id, statId);
  }
}
