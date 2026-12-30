import { Module } from '@nestjs/common';
import { SourcesModule } from '../sources/sources.module.js';
import { BracketRecomputeService } from './bracket-recompute.service.js';
import { BracketController } from './bracket.controller.js';
import { BracketPlanService } from './bracket-plan.service.js';
import { BracketService } from './bracket.service.js';
import { RoundBestOfService } from './round-best-of.service.js';
import { SwissRoundsService } from './swiss-rounds.service.js';
import { LeaderboardController } from './leaderboard.controller.js';
import { OverallLeaderboardController } from './overall-leaderboard.controller.js';
import { LeaderboardService } from './leaderboard.service.js';
import {
  MatchPlacementsController,
  MatchResultsController,
} from './match-results.controller.js';
import { MatchPlacementsService } from './match-placements.service.js';
import { FfaRoundsService } from './ffa-rounds.service.js';
import { MatchResultsService } from './match-results.service.js';
import { MatchScheduleController } from './match-schedule.controller.js';
import { MatchScheduleService } from './match-schedule.service.js';
import { ScoringController } from './scoring.controller.js';
import { ScoringService } from './scoring.service.js';
import { TournamentEventsService } from './tournament-events.service.js';
import { ResultImportController } from './result-import.controller.js';
import { ResultImportService } from './result-import.service.js';
import { SourceImportController } from './source-import.controller.js';
import { SourceImportService } from './source-import.service.js';
import { ParticipantImportController } from './participant-import.controller.js';
import { ParticipantImportService } from './participant-import.service.js';
import { TournamentRegistrationController } from './tournament-registration.controller.js';
import { TournamentRegistrationService } from './tournament-registration.service.js';
import { TournamentTeamsController } from './tournament-teams.controller.js';
import { TournamentTeamsService } from './tournament-teams.service.js';
import { TournamentsController } from './tournaments.controller.js';
import { TournamentsService } from './tournaments.service.js';

@Module({
  imports: [SourcesModule],
  controllers: [
    TournamentsController,
    TournamentTeamsController,
    TournamentRegistrationController,
    ParticipantImportController,
    ResultImportController,
    SourceImportController,
    BracketController,
    MatchResultsController,
    MatchPlacementsController,
    MatchScheduleController,
    ScoringController,
    LeaderboardController,
    OverallLeaderboardController,
  ],
  providers: [
    TournamentsService,
    TournamentTeamsService,
    TournamentRegistrationService,
    ParticipantImportService,
    ResultImportService,
    SourceImportService,
    BracketService,
    BracketPlanService,
    BracketRecomputeService,
    MatchResultsService,
    MatchPlacementsService,
    MatchScheduleService,
    RoundBestOfService,
    SwissRoundsService,
    FfaRoundsService,
    ScoringService,
    LeaderboardService,
    TournamentEventsService,
  ],
})
export class TournamentsModule {}
