import { IsString, Length } from 'class-validator';
import { Trim } from '../../common/trim.js';

export class CancelQuestionDto {
  /**
   * Shown to everyone who sees the question
   * @example "La statistique ne sera pas relevée"
   */
  @Trim()
  @IsString({ message: 'reason must be a string' })
  @Length(3, 500, { message: 'reason must be between 3 and 500 characters' })
  reason: string;
}
