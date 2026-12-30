import { Module } from '@nestjs/common';
import { TournamentsModule } from '../tournaments/tournaments.module.js';
import { AnswersService } from './answers.service.js';
import { QuestionFactsService } from './question-facts.service.js';
import { QuestionsController } from './questions.controller.js';
import { QuestionsService } from './questions.service.js';

@Module({
  imports: [TournamentsModule],
  controllers: [QuestionsController],
  providers: [QuestionsService, AnswersService, QuestionFactsService],
})
export class QuestionsModule {}
