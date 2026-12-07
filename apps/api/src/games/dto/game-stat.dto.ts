import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Length,
} from 'class-validator';
import { Trim } from '../../common/trim.js';

export const STAT_TYPES = ['number', 'choice', 'player'] as const;
export const STAT_SCOPES = ['round', 'team', 'player'] as const;
export type StatTypeValue = (typeof STAT_TYPES)[number];
export type StatScopeValue = (typeof STAT_SCOPES)[number];

// " Ascent ", "", "Bind" gives "Ascent", "Bind": blank lines are dropped
const TrimOptions = () =>
  Transform(({ value }: { value: unknown }) =>
    Array.isArray(value)
      ? value
          .map((v) => (typeof v === 'string' ? v.trim() : v))
          .filter((v) => v !== '')
      : value,
  );

const OPTIONS_SHAPE = 'options must be a list of values';

export class CreateGameStatDto {
  @Trim()
  @IsString({ message: 'name must be a string' })
  @Length(1, 40, { message: 'name must be between 1 and 40 characters' })
  name: string;

  @IsIn(STAT_TYPES, { message: 'type must be one of number, choice, player' })
  type: StatTypeValue;

  @IsIn(STAT_SCOPES, { message: 'scope must be one of round, team, player' })
  scope: StatScopeValue;

  // The values to pick from: required for a choice, refused otherwise
  @IsOptional()
  @TrimOptions()
  @IsArray({ message: OPTIONS_SHAPE })
  @ArrayMaxSize(100, { message: 'options must have 100 values or fewer' })
  @IsString({ each: true, message: OPTIONS_SHAPE })
  @Length(1, 40, {
    each: true,
    message: 'each option must be between 1 and 40 characters',
  })
  options?: string[];
}

// Type and scope can change only while no result uses the statistic
export class UpdateGameStatDto {
  @IsOptional()
  @Trim()
  @IsString({ message: 'name must be a string' })
  @Length(1, 40, { message: 'name must be between 1 and 40 characters' })
  name?: string;

  @IsOptional()
  @IsIn(STAT_TYPES, { message: 'type must be one of number, choice, player' })
  type?: StatTypeValue;

  @IsOptional()
  @IsIn(STAT_SCOPES, { message: 'scope must be one of round, team, player' })
  scope?: StatScopeValue;

  @IsOptional()
  @TrimOptions()
  @IsArray({ message: OPTIONS_SHAPE })
  @ArrayMaxSize(100, { message: 'options must have 100 values or fewer' })
  @IsString({ each: true, message: OPTIONS_SHAPE })
  @Length(1, 40, {
    each: true,
    message: 'each option must be between 1 and 40 characters',
  })
  options?: string[];

  // A hidden statistic is no longer asked in the result form
  @IsOptional()
  @IsBoolean({ message: 'hidden must be true or false' })
  hidden?: boolean;
}
