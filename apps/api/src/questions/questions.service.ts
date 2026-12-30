import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { fieldException } from '../common/validation-errors.js';
import {
  concernedMatches,
  firstStart,
  meets,
  questionLock,
  questionOptions,
  type QuestionRequirements,
  type QuestionTemplateCode,
} from '../engine/questions.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BracketRecomputeService } from '../tournaments/bracket-recompute.service.js';
import { TournamentsService } from '../tournaments/tournaments.service.js';
import { CreateQuestionDto } from './dto/create-question.dto.js';
import { UpdateQuestionDto } from './dto/update-question.dto.js';
import {
  QuestionFactsService,
  type TournamentFacts,
} from './question-facts.service.js';
import {
  codeOf,
  questionInclude,
  toQuestion,
  type QuestionRow,
} from './question-response.js';
import { promptOf, rangeLabel } from './question-text.js';

type Tx = Prisma.TransactionClient;

const isOpen = (
  template: QuestionTemplateCode,
  facts: TournamentFacts,
  participant?: string,
) =>
  questionLock(
    { cancelled: false, locksAt: null },
    concernedMatches(template, facts, participant),
    new Date(),
  ).reason === null;

/**
 * The Pick'em questions of a tournament, built by an admin from the
 * templates it can resolve (ticket #145). Answers are in AnswersService.
 */
@Injectable()
export class QuestionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tournaments: TournamentsService,
    private readonly facts: QuestionFactsService,
    private readonly recompute: BracketRecomputeService,
  ) {}

  // Same visibility as the tournament itself
  async list(tournamentId: string, user?: AuthUser) {
    const { id } = await this.tournaments.findOne(tournamentId, user);
    const rows = await this.prisma.question.findMany({
      where: { tournamentId: id },
      include: questionInclude,
      orderBy: [{ template: { position: 'asc' } }, { createdAt: 'asc' }],
    });
    if (!rows.length) return [];
    const facts = await this.factsOf(id);
    return rows.map((row) => toQuestion(row, facts));
  }

  // The templates this tournament can resolve and whose first match is
  // still to come, with what each lets the admin choose
  async offers(tournamentId: string, user: AuthUser) {
    const { id } = await this.tournaments.findOne(tournamentId, user);
    const [facts, templates] = await Promise.all([
      this.factsOf(id),
      this.prisma.questionTemplate.findMany({ orderBy: { position: 'asc' } }),
    ]);
    const offers = templates.flatMap((row) => {
      const template = row.code as QuestionTemplateCode;
      if (!meets(row.requires as QuestionRequirements, facts)) return [];
      const participants =
        template === 'final_place'
          ? facts.participants.filter((p) => isOpen(template, facts, p))
          : [];
      if (
        template === 'final_place'
          ? !participants.length
          : !isOpen(template, facts)
      )
        return [];
      return [
        {
          template,
          name: row.name,
          participants: participants.map((p) => ({
            id: p,
            name: facts.names.get(p)!,
          })),
          stats:
            template === 'most_chosen_stat'
              ? facts.choiceStats.map(({ id, name }) => ({ id, name }))
              : [],
        },
      ];
    });
    return { hasBracket: facts.stages.length > 0, templates: offers };
  }

  async create(tournamentId: string, dto: CreateQuestionDto, user: AuthUser) {
    const { id } = await this.tournaments.findOne(tournamentId, user);
    return this.prisma.$transaction(async (tx) => {
      // Read under the lock, so a result cannot land between check and save
      await this.recompute.lock(tx, id);
      const facts = await this.factsOf(id, tx);
      const template = await tx.questionTemplate.findUniqueOrThrow({
        where: { code: dto.template },
      });
      if (!meets(template.requires as QuestionRequirements, facts)) {
        throw fieldException(
          'template',
          'template cannot be resolved by this tournament',
        );
      }
      const subject = this.subjectOf(dto, facts);
      const concerned = concernedMatches(
        dto.template,
        facts,
        subject.registrationId,
      );
      const locksAt = this.checkLock(dto.locksAt, concerned);
      if (
        questionLock({ cancelled: false, locksAt }, concerned, new Date())
          .reason
      ) {
        throw new ConflictException(
          'The first match of this question has started: it can no longer be asked',
        );
      }
      const same = await tx.question.findFirst({
        where: {
          tournamentId: id,
          templateId: template.id,
          ...subject,
          voidedAt: null,
        },
      });
      if (same) {
        throw new ConflictException('This question is already asked');
      }
      const options = questionOptions(dto.template, facts, subject.statId);
      const row = await tx.question.create({
        data: {
          tournamentId: id,
          templateId: template.id,
          ...subject,
          prompt: promptOf(dto.template, {
            participant: facts.names.get(subject.registrationId ?? ''),
            stat: facts.choiceStats.find((s) => s.id === subject.statId)?.name,
          }),
          points: dto.points,
          locksAt,
          options: {
            create: options.map((option, i) => ({
              position: i + 1,
              ...('participant' in option
                ? {
                    label: facts.names.get(option.participant)!,
                    registrationId: option.participant,
                  }
                : 'range' in option
                  ? {
                      label: rangeLabel(dto.template, option.range),
                      condition: { ...option.range },
                    }
                  : { label: option.value }),
            })),
          },
        },
        include: questionInclude,
      });
      return toQuestion(row, facts);
    });
  }

  async update(id: string, dto: UpdateQuestionDto) {
    return this.change(id, async (tx, row, facts) => {
      this.assertUnanswered(row);
      if (row.voidedAt) {
        throw new ConflictException('This question is already cancelled');
      }
      const locksAt =
        dto.locksAt === undefined
          ? undefined
          : this.checkLock(
              dto.locksAt,
              concernedMatches(codeOf(row), facts, row.registrationId),
            );
      const next = await tx.question.update({
        where: { id },
        data: { points: dto.points ?? undefined, locksAt },
        include: questionInclude,
      });
      return toQuestion(next, facts);
    });
  }

  async remove(id: string) {
    await this.change(id, async (tx, row) => {
      this.assertUnanswered(row);
      await tx.question.delete({ where: { id } });
    });
  }

  // Answered or not, and at any time: nobody wins or loses points on it
  async cancel(id: string, reason: string, user: AuthUser) {
    return this.change(id, async (tx, row, facts) => {
      if (row.voidedAt) {
        throw new ConflictException('This question is already cancelled');
      }
      const next = await tx.question.update({
        where: { id },
        data: {
          voidedAt: new Date(),
          voidedReason: reason,
          voidedById: user.id,
        },
        include: questionInclude,
      });
      return toQuestion(next, facts);
    });
  }

  // Runs a change alone on its question: the row lock makes an answer sent
  // at the same time wait, and the other way round
  private async change<T>(
    id: string,
    action: (tx: Tx, row: QuestionRow, facts: TournamentFacts) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM question WHERE id = ${id}::uuid FOR UPDATE`;
      const row = await tx.question.findUnique({
        where: { id },
        include: questionInclude,
      });
      if (!row) throw new NotFoundException(`No question ${id}`);
      return action(tx, row, await this.factsOf(row.tournamentId, tx));
    });
  }

  private assertUnanswered(row: QuestionRow) {
    if (row._count.answers > 0) {
      throw new ConflictException(
        'This question has answers: it can only be cancelled',
      );
    }
  }

  // The participant or the statistic a template is about, and no other
  private subjectOf(dto: CreateQuestionDto, facts: TournamentFacts) {
    const about = {
      participantId: dto.template === 'final_place',
      statId: dto.template === 'most_chosen_stat',
    };
    for (const field of ['participantId', 'statId'] as const) {
      if (about[field] && !dto[field]) {
        throw fieldException(field, `${field} is required`);
      }
      if (!about[field] && dto[field]) {
        throw fieldException(field, `${field} is not used by this template`);
      }
    }
    if (dto.participantId && !facts.names.has(dto.participantId)) {
      throw fieldException(
        'participantId',
        'participantId must be a participant of this tournament',
      );
    }
    if (dto.statId && !facts.choiceStats.some((s) => s.id === dto.statId)) {
      throw fieldException(
        'statId',
        'statId must be a statistic with a list of choices of this game',
      );
    }
    return {
      registrationId: dto.participantId ?? null,
      statId: dto.statId ?? null,
    };
  }

  private checkLock(
    value: string | null | undefined,
    concerned: Parameters<typeof firstStart>[0],
  ) {
    if (!value) return null;
    const locksAt = new Date(value);
    if (locksAt <= new Date()) {
      throw fieldException('locksAt', 'locksAt must be in the future');
    }
    const start = firstStart(concerned);
    if (start && locksAt > start) {
      throw fieldException(
        'locksAt',
        'locksAt must not be after the start of the first match concerned',
      );
    }
    return locksAt;
  }

  private async factsOf(tournamentId: string, tx?: Tx) {
    return (await this.facts.read([tournamentId], tx)).get(tournamentId)!;
  }
}
