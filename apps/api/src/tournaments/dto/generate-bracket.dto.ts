import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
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
  'ffa',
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

// FFA: after round afterRound, only the keep best play on
export class CutDto {
  @IsInt({ message: 'afterRound must be a whole number' })
  @Min(1, { message: 'afterRound must be 1 or more' })
  afterRound: number;

  @IsInt({ message: 'keep must be a whole number' })
  @Min(2, { message: 'keep must be 2 or more' })
  keep: number;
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
    message:
      'format must be single_elim, double_elim, round_robin, swiss or ffa',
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

  // Swiss: number of rounds, ⌈log2(teams)⌉ when left out. Checked by the
  // service: teams - 1 at most, so nobody meets twice. FFA: 3 when left
  // out, 20 at most.
  @IsOptional()
  @IsInt({ message: 'rounds must be a whole number' })
  @Min(1, { message: 'rounds must be 1 or more' })
  rounds?: number;

  // FFA only: most teams in a lobby, 16 when left out
  @IsOptional()
  @IsInt({ message: 'lobbySize must be a whole number' })
  @Min(2, { message: 'lobbySize must be 2 or more' })
  @Max(16, { message: 'lobbySize must be 16 or less' })
  lobbySize?: number;

  // FFA only: points of the 1st, 2nd... place; a place past the list is
  // worth 0. 10, 7, 5, 4, 3, 2, 1 when left out
  @IsOptional()
  @IsArray({ message: 'placementPoints must be a list of points' })
  @ArrayMinSize(1, { message: 'placementPoints must give at least 1 place' })
  @ArrayMaxSize(16, { message: 'placementPoints must give 16 places at most' })
  @IsInt({ each: true, message: 'each placement is worth a whole number' })
  @Min(0, { each: true, message: 'each placement is worth 0 or more' })
  @Max(100, { each: true, message: 'each placement is worth 100 or less' })
  placementPoints?: number[];

  // FFA only: rounds after which only the best play on
  @IsOptional()
  @IsArray({ message: 'cuts must be a list of afterRound and keep' })
  @ValidateNested({ each: true })
  @Type(() => CutDto)
  cuts?: CutDto[];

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
