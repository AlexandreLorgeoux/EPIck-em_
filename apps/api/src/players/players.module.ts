import { Module } from '@nestjs/common';
import { PlayerSpaceController } from './player-space.controller.js';
import { PlayerSpaceService } from './player-space.service.js';
import { PlayersController } from './players.controller.js';
import { PlayersService } from './players.service.js';

@Module({
  controllers: [PlayersController, PlayerSpaceController],
  providers: [PlayersService, PlayerSpaceService],
})
export class PlayersModule {}
