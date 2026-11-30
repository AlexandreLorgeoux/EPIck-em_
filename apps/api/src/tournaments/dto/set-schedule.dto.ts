import { IsISO8601, Matches, ValidateIf } from 'class-validator';

const DATE =
  'scheduledAt must be a date with a time zone, such as 2026-12-05T14:00:00Z, or null';

// The start of a match; null clears it
export class SetScheduleDto {
  // Required: null is a value here, only a missing field is refused
  @ValidateIf((dto: SetScheduleDto) => dto.scheduledAt !== null)
  @IsISO8601({ strict: true }, { message: DATE })
  // Without an offset the instant would depend on the server's zone
  @Matches(/(Z|[+-]\d{2}:?\d{2})$/i, { message: DATE })
  scheduledAt: string | null;
}
