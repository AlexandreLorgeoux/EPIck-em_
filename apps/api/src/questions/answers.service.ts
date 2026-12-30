import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { fieldException } from '../common/validation-errors.js';
import type { QuestionLockReason } from '../engine/questions.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AnswerQuestionDto } from './dto/answer-question.dto.js';
import { ListAnswersQuery } from './dto/list-answers.query.js';
import { QuestionFactsService } from './question-facts.service.js';
import { lockOf, questionInclude, toQuestion } from './question-response.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const lockMessages: Record<QuestionLockReason, string> = {
  cancelled: 'This question is cancelled: it takes no answer',
  closed: 'The time to answer this question is over',
  started: 'The first match of this question has started: answers are locked',
  played: 'A match of this question is played: answers are locked',
};

/**
 * What users answer to the Pick'em questions. Answers are append-only: a
 * change is a new version, and the highest one counts.
 */
@Injectable()
export class AnswersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly facts: QuestionFactsService,
  ) {}

  // Answers a question, or changes the answer until the lock
  async answer(questionId: string, dto: AnswerQuestionDto, user: AuthUser) {
    try {
      await this.prisma.$transaction(async (tx) => {
        // Shared: users answer together, but not while an admin changes
        // or cancels the question
        await tx.$queryRaw`SELECT id FROM question WHERE id = ${questionId}::uuid FOR SHARE`;
        const row = await tx.question.findUnique({
          where: { id: questionId },
          include: {
            ...questionInclude,
            tournament: { select: { lifecycle: true, ownerUserId: true } },
          },
        });
        if (!row || row.tournament.lifecycle === 'draft') {
          throw new NotFoundException(`No question ${questionId}`);
        }
        // Same rule as match predictions (ticket #108)
        if (user.role === 'admin' && row.tournament.ownerUserId === user.id) {
          throw new ForbiddenException(
            'An admin cannot predict on a tournament they run',
          );
        }
        const facts = (await this.facts.read([row.tournamentId], tx)).get(
          row.tournamentId,
        )!;
        const { reason } = lockOf(row, facts);
        if (reason) {
          throw new ConflictException({
            statusCode: 409,
            error: 'Conflict',
            code: 'question_locked',
            reason,
            message: lockMessages[reason],
          });
        }
        this.checkOptions(row, dto.optionIds);
        const last = await tx.answer.aggregate({
          where: { questionId, userId: user.id },
          _max: { version: true },
        });
        await tx.answer.create({
          data: {
            questionId,
            userId: user.id,
            version: (last._max.version ?? 0) + 1,
            choices: {
              create: dto.optionIds.map((optionId) => ({ optionId })),
            },
          },
        });
      });
    } catch (caught) {
      // Two requests at once: the unique index keeps one per version
      if (
        caught instanceof Prisma.PrismaClientKnownRequestError &&
        caught.code === 'P2002'
      ) {
        throw new ConflictException(
          'Your answer was changed at the same time: check it and try again',
        );
      }
      throw caught;
    }
    const [mine] = await this.find({ userId: user.id, questionId });
    return mine;
  }

  // The signed-in user's current answers, newest tournament last
  async listMine(user: AuthUser, query: ListAnswersQuery) {
    const tournament = query.tournament
      ? UUID.test(query.tournament)
        ? { id: query.tournament }
        : { slug: query.tournament }
      : undefined;
    return this.find({
      userId: user.id,
      question: tournament ? { tournament } : undefined,
    });
  }

  private async find(where: Prisma.AnswerWhereInput) {
    const rows = await this.prisma.answer.findMany({
      where,
      // The highest version of each
      distinct: ['questionId'],
      orderBy: [{ questionId: 'asc' }, { version: 'desc' }],
      include: {
        choices: {
          orderBy: { option: { position: 'asc' } },
          select: { optionId: true },
        },
        question: {
          include: {
            ...questionInclude,
            tournament: { select: { id: true, slug: true, name: true } },
            template: { select: { code: true, picks: true, position: true } },
          },
        },
      },
    });
    const facts = await this.facts.read([
      ...new Set(rows.map((r) => r.question.tournamentId)),
    ]);
    // Same order as the questions of the tournament
    rows.sort(
      ({ question: a }, { question: b }) =>
        a.tournamentId.localeCompare(b.tournamentId) ||
        a.template.position - b.template.position ||
        a.createdAt.getTime() - b.createdAt.getTime(),
    );
    return rows.map(({ question, choices, submittedAt }) => ({
      tournament: question.tournament,
      question: toQuestion(question, facts.get(question.tournamentId)!),
      optionIds: choices.map((c) => c.optionId),
      submittedAt,
    }));
  }

  private checkOptions(
    question: { template: { picks: number }; options: { id: string }[] },
    optionIds: string[],
  ) {
    const { picks } = question.template;
    if (optionIds.length !== picks) {
      throw fieldException(
        'optionIds',
        `optionIds must have exactly ${picks} option(s)`,
      );
    }
    if (!optionIds.every((id) => question.options.some((o) => o.id === id))) {
      throw fieldException(
        'optionIds',
        'optionIds must be options of this question',
      );
    }
  }
}
