import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export const SEEDING_MODES = ['manual', 'auto'] as const;
export const BRACKET_FORMATS = [
  'single_elim',
  'double_elim',
  'round_robin',
  'swiss',
] as const;
export const BEST_OF = [1, 3, 5] as const;
export const GROUP_DRAWS = ['snake', 'manual'] as const;
// What a round robin or Swiss stage can lead to
export const FINAL_FORMATS = ['single_elim', 'double_elim'] as const;

const POINTS = (field: string) => ({
  int: { message: `${field} must be a whole number of points` },
  min: { message: `${field} must be 0 or more` },
  max: { message: `${field} must be 100 or less` },
});

// Points of a round robin match: win, draw, loss
export class PointsScaleDto {
  @IsInt(POINTS('win').int)
  @Min(0, POINTS('win').min)
  @Max(100, POINTS('win').max)
  win: number;

  @IsInt(POINTS('draw').int)
  @Min(0, POINTS('draw').min)
  @Max(100, POINTS('draw').max)
  draw: number;

  @IsInt(POINTS('loss').int)
  @Min(0, POINTS('loss').min)
  @Max(100, POINTS('loss').max)
  loss: number;
}

// A rank in a group of the first stage: "2nd of group B"
export class PlacementDto {
  @Matches(/^[A-P]$/, { message: 'group must be a group letter, A to P' })
  group: string;

  @IsInt({ message: 'rank must be a whole number' })
  @Min(1, { message: 'rank must be 1 or more' })
  rank: number;
}

// The bracket that follows a round robin or Swiss stage, fed by its best
// teams. Checked by the service against the groups.
export class FinalStageDto {
  @IsIn(FINAL_FORMATS, {
    message: 'format must be single_elim or double_elim',
  })
  format: (typeof FINAL_FORMATS)[number];

  // auto: the first of every group, then the second...; manual: in the
  // order of placements
  @IsIn(SEEDING_MODES, { message: 'seeding must be manual or auto' })
  seeding: (typeof SEEDING_MODES)[number];

  // auto: how many teams of each group go through, 2 when left out
  @IsOptional()
  @IsInt({ message: 'perGroup must be a whole number' })
  @Min(1, { message: 'perGroup must be 1 or more' })
  perGroup?: number;

  // manual: the rank of each seed of the bracket, best seed first
  @IsOptional()
  @IsArray({ message: 'placements must be a list of group and rank' })
  @ValidateNested({ each: true })
  @Type(() => PlacementDto)
  placements?: PlacementDto[];

  // 1 when left out
  @IsOptional()
  @IsIn(BEST_OF, { message: 'bestOf must be 1, 3 or 5' })
  bestOf?: (typeof BEST_OF)[number];

  // Double elimination only, true when left out
  @IsOptional()
  @IsBoolean({ message: 'grandFinalReset must be true or false' })
  grandFinalReset?: boolean;
}

export class GenerateBracketDto {
  // manual: use the seeds set with PUT /seeding; auto: random seeds
  @IsIn(SEEDING_MODES, { message: 'seeding must be manual or auto' })
  seeding: (typeof SEEDING_MODES)[number];

  // Single elimination when left out
  @IsOptional()
  @IsIn(BRACKET_FORMATS, {
    message: 'format must be single_elim, double_elim, round_robin or swiss',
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

  // Round robin only: number of groups, 1 when left out
  @IsOptional()
  @IsInt({ message: 'groups must be a whole number' })
  @Min(1, { message: 'groups must be 1 or more' })
  @Max(16, { message: 'groups must be 16 or less' })
  groups?: number;

  // Round robin only: snake by seed (the default), or the groups given in
  // groupTeams
  @IsOptional()
  @IsIn(GROUP_DRAWS, { message: 'groupDraw must be snake or manual' })
  groupDraw?: (typeof GROUP_DRAWS)[number];

  // Manual groups: team ids of each group, best seed first. Checked by the
  // service: every team of the tournament once, at least 2 per group.
  @IsOptional()
  @IsArray({ message: 'groupTeams must be a list of groups of team ids' })
  groupTeams?: string[][];

  // Swiss only: number of rounds, ⌈log2(teams)⌉ when left out. Checked
  // by the service: teams - 1 at most, so nobody meets twice.
  @IsOptional()
  @IsInt({ message: 'rounds must be a whole number' })
  @Min(1, { message: 'rounds must be 1 or more' })
  rounds?: number;

  // Round robin only: 3, 1 and 0 when left out
  @IsOptional()
  @ValidateNested()
  @Type(() => PointsScaleDto)
  points?: PointsScaleDto;

  // Round robin or Swiss only: a bracket played by the best teams once
  // every match of the stage is decided
  @IsOptional()
  @ValidateNested()
  @Type(() => FinalStageDto)
  finalStage?: FinalStageDto;
}
