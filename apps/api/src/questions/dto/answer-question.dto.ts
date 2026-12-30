import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsUUID,
} from 'class-validator';

const SHAPE = 'optionIds must list the options chosen';

export class AnswerQuestionDto {
  /** The options chosen: one, or two different ones for the finalists */
  @IsArray({ message: SHAPE })
  @ArrayMinSize(1, { message: SHAPE })
  @ArrayMaxSize(10, { message: SHAPE })
  @ArrayUnique({ message: 'optionIds must be different options' })
  @IsUUID('all', { each: true, message: 'each option must be a valid UUID' })
  optionIds: string[];
}
