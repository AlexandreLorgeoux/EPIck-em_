import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Public, Roles } from '../auth/roles.decorator.js';
import { uuidParam } from '../common/uuid-param.pipe.js';
import { AnswersService } from './answers.service.js';
import { AnswerQuestionDto } from './dto/answer-question.dto.js';
import { CancelQuestionDto } from './dto/cancel-question.dto.js';
import { CreateQuestionDto } from './dto/create-question.dto.js';
import { ListAnswersQuery } from './dto/list-answers.query.js';
import { UpdateQuestionDto } from './dto/update-question.dto.js';
import { QuestionsService } from './questions.service.js';

@Controller()
export class QuestionsController {
  constructor(
    private readonly questions: QuestionsService,
    private readonly answers: AnswersService,
  ) {}

  /** The Pick'em questions of a tournament, without anyone's answers */
  @Public()
  @Get('tournaments/:id/questions')
  list(@Param('id', uuidParam()) id: string, @CurrentUser() user?: AuthUser) {
    return this.questions.list(id, user);
  }

  /** The question templates this tournament can resolve */
  @Roles('admin')
  @Get('tournaments/:id/question-templates')
  offers(@Param('id', uuidParam()) id: string, @CurrentUser() user: AuthUser) {
    return this.questions.offers(id, user);
  }

  /** Asks a question built from a template */
  @Roles('admin')
  @Post('tournaments/:id/questions')
  create(
    @Param('id', uuidParam()) id: string,
    @Body() dto: CreateQuestionDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.questions.create(id, dto, user);
  }

  /** Changes the points or the lock, until someone answers */
  @Roles('admin')
  @Patch('questions/:id')
  update(@Param('id', uuidParam()) id: string, @Body() dto: UpdateQuestionDto) {
    return this.questions.update(id, dto);
  }

  /** Deletes a question nobody answered */
  @Roles('admin')
  @Delete('questions/:id')
  @HttpCode(204)
  remove(@Param('id', uuidParam()) id: string) {
    return this.questions.remove(id);
  }

  /** Cancels a question, with a reason shown to everyone */
  @Roles('admin')
  @Post('questions/:id/cancel')
  @HttpCode(200)
  cancel(
    @Param('id', uuidParam()) id: string,
    @Body() dto: CancelQuestionDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.questions.cancel(id, dto.reason, user);
  }

  /** Answers a question, or changes the answer until the lock */
  @Put('questions/:id/answer')
  answer(
    @Param('id', uuidParam()) id: string,
    @Body() dto: AnswerQuestionDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.answers.answer(id, dto, user);
  }

  /** The signed-in user's answers, each with its question */
  @Get('me/answers')
  listMine(@Query() query: ListAnswersQuery, @CurrentUser() user: AuthUser) {
    return this.answers.listMine(user, query);
  }
}
