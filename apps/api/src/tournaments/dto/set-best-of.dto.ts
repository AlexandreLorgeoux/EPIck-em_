import { IsIn, IsInt, IsOptional, Min } from 'class-validator';
import { BEST_OF } from './generate-bracket.dto.js';

export const BRACKET_SIDES = ['winners', 'losers', 'grand_final'] as const;

// The best-of of every match of one round
export class SetBestOfDto {
  // Position of the stage, 1 when left out
  @IsOptional()
  @IsInt({ message: 'stage must be a whole number' })
  @Min(1, { message: 'stage must be 1 or more' })
  stage?: number;

  @IsIn(BRACKET_SIDES, {
    message: 'bracket must be winners, losers or grand_final',
  })
  bracket: (typeof BRACKET_SIDES)[number];

  @IsInt({ message: 'round must be a whole number' })
  @Min(1, { message: 'round must be 1 or more' })
  round: number;

  @IsIn(BEST_OF, { message: 'bestOf must be 1, 3 or 5' })
  bestOf: (typeof BEST_OF)[number];
}
