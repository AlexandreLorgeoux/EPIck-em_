import { IsInt, IsISO8601, IsOptional, Max, Min } from 'class-validator';

// What can still change before the first answer; the question itself is
// deleted and made again
export class UpdateQuestionDto {
  /**
   * Points for a right answer
   * @example 5
   */
  @IsOptional()
  @IsInt({ message: 'points must be a whole number' })
  @Min(1, { message: 'points must be between 1 and 100' })
  @Max(100, { message: 'points must be between 1 and 100' })
  points?: number;

  /**
   * When answers close; null for the first match concerned
   * @example "2027-01-09T13:00:00.000Z"
   */
  @IsOptional()
  @IsISO8601(
    { strict: true },
    { message: 'locksAt must be a date and time in ISO 8601 format' },
  )
  locksAt?: string | null;
}
