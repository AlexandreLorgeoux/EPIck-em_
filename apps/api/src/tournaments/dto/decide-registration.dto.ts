import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { Trim } from '../../common/trim.js';

export const REGISTRATION_DECISIONS = ['accepted', 'refused'] as const;

export class DecideRegistrationDto {
  /** @example "accepted" */
  @IsIn(REGISTRATION_DECISIONS, {
    message: `decision must be one of: ${REGISTRATION_DECISIONS.join(', ')}`,
  })
  decision: (typeof REGISTRATION_DECISIONS)[number];

  /**
   * Kept in the audit log
   * @example "Roster complete, welcome!"
   */
  @IsOptional()
  @Trim()
  @IsString({ message: 'reason must be a string' })
  @MaxLength(500, { message: 'reason must be at most 500 characters' })
  reason?: string;
}
