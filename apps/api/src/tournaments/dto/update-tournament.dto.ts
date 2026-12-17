import {
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  IsTimeZone,
  Length,
  MaxLength,
} from 'class-validator';
import { Trim } from '../../common/trim.js';
import {
  PARTICIPANT_KINDS,
  VENUE_MODES,
  type ParticipantKindValue,
  type VenueModeValue,
} from './tournament-details.js';

// Every field is optional; null clears description, rules, venue and dates.
// Team sizes are changed with the registration settings.
export class UpdateTournamentDto {
  @IsOptional()
  @Trim()
  @IsString({ message: 'name must be a string' })
  @Length(3, 80, { message: 'name must be between 3 and 80 characters' })
  name?: string;

  @IsOptional()
  @Trim()
  @IsString({ message: 'game must be a string' })
  @Length(2, 60, { message: 'game must be between 2 and 60 characters' })
  game?: string;

  @IsOptional()
  @Trim()
  @IsString({ message: 'description must be a string or null' })
  @MaxLength(2000, { message: 'description must be at most 2000 characters' })
  description?: string | null;

  @IsOptional()
  @Trim()
  @IsString({ message: 'rulesText must be a string or null' })
  @MaxLength(10000, { message: 'rulesText must be at most 10000 characters' })
  rulesText?: string | null;

  @IsOptional()
  @IsIn(VENUE_MODES, {
    message: `venueMode must be one of: ${VENUE_MODES.join(', ')}`,
  })
  venueMode?: VenueModeValue;

  @IsOptional()
  @Trim()
  @IsString({ message: 'venue must be a string or null' })
  @MaxLength(200, { message: 'venue must be at most 200 characters' })
  venue?: string | null;

  // Only while no one is registered
  @IsOptional()
  @IsIn(PARTICIPANT_KINDS, {
    message: `participantKind must be one of: ${PARTICIPANT_KINDS.join(', ')}`,
  })
  participantKind?: ParticipantKindValue;

  @IsOptional()
  @IsTimeZone({ message: 'timezone must be a time zone such as Europe/Paris' })
  timezone?: string;

  @IsOptional()
  @IsISO8601(
    {},
    {
      message: 'startsAt must be a date such as 2026-12-05T14:00:00Z, or null',
    },
  )
  startsAt?: string | null;

  @IsOptional()
  @IsISO8601(
    {},
    { message: 'endsAt must be a date such as 2026-12-06T20:00:00Z, or null' },
  )
  endsAt?: string | null;
}
