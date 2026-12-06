import { Type } from 'class-transformer';
import { IsInt, IsOptional, Min } from 'class-validator';

export class BracketQuery {
  // Position of the stage, 1 is the first; the stage being played when
  // left out
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'stage must be a whole number' })
  @Min(1, { message: 'stage must be 1 or more' })
  stage?: number;
}
