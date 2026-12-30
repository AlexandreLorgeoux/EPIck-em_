import {
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import {
  QUESTION_TEMPLATES,
  type QuestionTemplateCode,
} from '../../engine/questions.js';

export class CreateQuestionDto {
  /**
   * Code of the template
   * @example "final_place"
   */
  @IsIn(QUESTION_TEMPLATES, {
    message: `template must be one of: ${QUESTION_TEMPLATES.join(', ')}`,
  })
  template: QuestionTemplateCode;

  /** The participant it is about (a registration id), for final_place only */
  @IsOptional()
  @IsUUID('all', { message: 'participantId must be a valid UUID' })
  participantId?: string;

  /** The statistic it is about, for most_chosen_stat only */
  @IsOptional()
  @IsUUID('all', { message: 'statId must be a valid UUID' })
  statId?: string;

  /**
   * Points for a right answer
   * @example 5
   */
  @IsInt({ message: 'points must be a whole number' })
  @Min(1, { message: 'points must be between 1 and 100' })
  @Max(100, { message: 'points must be between 1 and 100' })
  points: number;

  /**
   * When answers close; left out or null, at the first match concerned
   * @example "2027-01-09T13:00:00.000Z"
   */
  @IsOptional()
  @IsISO8601(
    { strict: true },
    { message: 'locksAt must be a date and time in ISO 8601 format' },
  )
  locksAt?: string | null;
}
