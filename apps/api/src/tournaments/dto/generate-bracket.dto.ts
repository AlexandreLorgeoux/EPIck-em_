import { IsBoolean, IsIn, IsOptional } from 'class-validator';

export const SEEDING_MODES = ['manual', 'auto'] as const;
export const BRACKET_FORMATS = ['single_elim', 'double_elim'] as const;
export const BEST_OF = [1, 3, 5] as const;

export class GenerateBracketDto {
  // manual: use the seeds set with PUT /seeding; auto: random seeds
  @IsIn(SEEDING_MODES, { message: 'seeding must be manual or auto' })
  seeding: (typeof SEEDING_MODES)[number];

  // Single elimination when left out
  @IsOptional()
  @IsIn(BRACKET_FORMATS, {
    message: 'format must be single_elim or double_elim',
  })
  format?: (typeof BRACKET_FORMATS)[number];

  // Double elimination only: replay the grand final when the losers
  // bracket side wins it. True when left out.
  @IsOptional()
  @IsBoolean({ message: 'grandFinalReset must be true or false' })
  grandFinalReset?: boolean;

  // Best-of of every match, 1 when left out; each round can change it
  // later with PUT /tournaments/:id/bracket/best-of
  @IsOptional()
  @IsIn(BEST_OF, { message: 'bestOf must be 1, 3 or 5' })
  bestOf?: (typeof BEST_OF)[number];
}
