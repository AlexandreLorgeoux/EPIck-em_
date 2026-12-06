import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Trim } from '../../common/trim.js';

const SCORES_SHAPE = 'scores must be two scores, slot 1 first';
const ROUND_SHAPE = 'each round must have two scores, slot 1 first';

// One value of a game statistic in a round. Who it is about and whether
// the value fits the statistic are checked against the game by the service.
export class RoundStatDto {
  @IsUUID('all', { message: 'statId must be a valid UUID' })
  statId: string;

  // The team, for a team statistic
  @IsOptional()
  @IsIn([1, 2], { message: 'slot must be 1 or 2' })
  slot?: 1 | 2;

  // The player, for a player statistic
  @IsOptional()
  @IsUUID('all', { message: 'playerId must be a valid UUID' })
  playerId?: string;

  // A whole number, an option of the list, or a player id (MVP)
  @IsNotEmpty({ message: 'value must not be empty' })
  value: number | string;
}

export class RoundDto {
  @IsArray({ message: ROUND_SHAPE })
  @ArrayMinSize(2, { message: ROUND_SHAPE })
  @ArrayMaxSize(2, { message: ROUND_SHAPE })
  @IsInt({ each: true, message: 'each round score must be a whole number' })
  @Min(0, { each: true, message: 'each round score must be 0 or more' })
  @Max(1_000_000, {
    each: true,
    message: 'each round score must be 1000000 or less',
  })
  scores: number[];

  @IsOptional()
  @IsArray({ message: 'stats must be a list' })
  @ArrayMaxSize(200, { message: 'stats must have 200 values or fewer' })
  @ValidateNested({ each: true })
  @Type(() => RoundStatDto)
  stats?: RoundStatDto[];
}

// Score of a played match, as the admin reads it from the game
export class RecordResultDto {
  @IsArray({ message: SCORES_SHAPE })
  @ArrayMinSize(2, { message: SCORES_SHAPE })
  @ArrayMaxSize(2, { message: SCORES_SHAPE })
  @IsInt({ each: true, message: 'each score must be a whole number' })
  @Min(0, { each: true, message: 'each score must be 0 or more' })
  @Max(1_000_000, { each: true, message: 'each score must be 1000000 or less' })
  scores: number[];

  // Checked against the scores, to catch a score typed the wrong way round.
  // null for a draw, which only a round robin match takes; a missing
  // field is refused.
  @ValidateIf((dto: RecordResultDto) => dto.winnerSlot !== null)
  @IsIn([1, 2], { message: 'winnerSlot must be 1 or 2' })
  winnerSlot: 1 | 2 | null;

  // The detail of the match, round by round (one per game of a best-of),
  // with the game's statistics. Optional: without it the match is saved
  // as one round with the score above, as before.
  @IsOptional()
  @IsArray({ message: 'rounds must be a list' })
  @ArrayMinSize(1, { message: 'rounds must have at least one round' })
  @ArrayMaxSize(5, { message: 'rounds must have 5 rounds or fewer' })
  @ValidateNested({ each: true })
  @Type(() => RoundDto)
  rounds?: RoundDto[];

  // Why the result changes: required to correct a match that has one
  @IsOptional()
  @Trim()
  @IsString({ message: 'reason must be a string' })
  @Length(3, 500, { message: 'reason must be between 3 and 500 characters' })
  reason?: string;
}
