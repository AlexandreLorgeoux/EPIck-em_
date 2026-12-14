import { Module } from '@nestjs/common';
import { TeamRosterController } from './team-roster.controller.js';
import { TeamRosterService } from './team-roster.service.js';
import { TeamsController } from './teams.controller.js';
import { TeamsService } from './teams.service.js';

@Module({
  controllers: [TeamsController, TeamRosterController],
  providers: [TeamsService, TeamRosterService],
})
export class TeamsModule {}
