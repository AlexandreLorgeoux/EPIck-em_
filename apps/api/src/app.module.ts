import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthModule } from './auth/auth.module.js';
import { RolesGuard } from './auth/roles.guard.js';
import { GamesModule } from './games/games.module.js';
import { PlayersModule } from './players/players.module.js';
import { PredictionsModule } from './predictions/predictions.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { ReadOnlyGuard } from './tournaments/read-only.guard.js';
import { TeamsModule } from './teams/teams.module.js';
import { TournamentsModule } from './tournaments/tournaments.module.js';
import { UsersModule } from './users/users.module.js';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    UsersModule,
    PlayersModule,
    TeamsModule,
    GamesModule,
    TournamentsModule,
    PredictionsModule,
  ],
  controllers: [],
  providers: [
    { provide: APP_GUARD, useClass: RolesGuard },
    // After RolesGuard, so a visitor is refused before anything is looked up
    { provide: APP_GUARD, useClass: ReadOnlyGuard },
  ],
})
export class AppModule {}
