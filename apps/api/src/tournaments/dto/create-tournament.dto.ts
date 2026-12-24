import {
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsTimeZone,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Trim } from '../../common/trim.js';
import {
  PARTICIPANT_KINDS,
  VENUE_MODES,
  type ParticipantKindValue,
  type VenueModeValue,
} from './tournament-details.js';

export class CreateTournamentDto {
  /** @example "Winter Cup" */
  @Trim()
  @IsString({ message: 'name must be a string' })
  @Length(3, 80, { message: 'name must be between 3 and 80 characters' })
  name: string;

  /**
   * Name of the game; an unknown game is created
   * @example "Rocket League"
   */
  @Trim()
  @IsString({ message: 'game must be a string' })
  @Length(2, 60, { message: 'game must be between 2 and 60 characters' })
  game: string;

  @IsOptional()
  @Trim()
  @IsString({ message: 'description must be a string' })
  @MaxLength(2000, { message: 'description must be at most 2000 characters' })
  description?: string;

  @IsOptional()
  @Trim()
  @IsString({ message: 'rulesText must be a string' })
  @MaxLength(10000, { message: 'rulesText must be at most 10000 characters' })
  rulesText?: string;

  /**
   * Online by default; on site or mixed needs the venue
   * @example "onsite"
   */
  @IsOptional()
  @IsIn(VENUE_MODES, {
    message: `venueMode must be one of: ${VENUE_MODES.join(', ')}`,
  })
  venueMode?: VenueModeValue;

  /** @example "Hall 3, Lyon" */
  @IsOptional()
  @Trim()
  @IsString({ message: 'venue must be a string' })
  @MaxLength(200, { message: 'venue must be at most 200 characters' })
  venue?: string;

  /**
   * Solo or team; the game's when left out
   * @example "team"
   */
  @IsOptional()
  @IsIn(PARTICIPANT_KINDS, {
    message: `participantKind must be one of: ${PARTICIPANT_KINDS.join(', ')}`,
  })
  participantKind?: ParticipantKindValue;

  // What a team may bring, as in the registration settings
  @IsOptional()
  @IsInt({ message: 'teamMinStarters must be a whole number' })
  @Min(1, { message: 'teamMinStarters must be between 1 and 100' })
  @Max(100, { message: 'teamMinStarters must be between 1 and 100' })
  teamMinStarters?: number;

  @IsOptional()
  @IsInt({ message: 'teamMaxStarters must be a whole number' })
  @Min(1, { message: 'teamMaxStarters must be between 1 and 100' })
  @Max(100, { message: 'teamMaxStarters must be between 1 and 100' })
  teamMaxStarters?: number;

  @IsOptional()
  @IsInt({ message: 'teamMaxSubstitutes must be a whole number' })
  @Min(0, { message: 'teamMaxSubstitutes must be between 0 and 100' })
  @Max(100, { message: 'teamMaxSubstitutes must be between 0 and 100' })
  teamMaxSubstitutes?: number;

  /**
   * Where its times are shown and typed; Europe/Paris by default
   * @example "Europe/Paris"
   */
  @IsOptional()
  @IsTimeZone({ message: 'timezone must be a time zone such as Europe/Paris' })
  timezone?: string;

  @IsOptional()
  @IsISO8601(
    {},
    { message: 'startsAt must be a date such as 2026-12-05T14:00:00Z' },
  )
  /** @example "2027-01-10T14:00:00Z" */
  startsAt?: string;

  @IsOptional()
  @IsISO8601(
    {},
    { message: 'endsAt must be a date such as 2026-12-06T20:00:00Z' },
  )
  endsAt?: string;
}
