import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';

export const VISIBILITIES = ['public', 'invite_only'] as const;
export const REGISTRATION_MODES = ['open', 'approval'] as const;

export class UpdateRegistrationSettingsDto {
  /**
   * Number of places; null removes the limit
   * @example 16
   */
  @IsOptional()
  @IsInt({ message: 'capacity must be a whole number' })
  @Min(1, { message: 'capacity must be between 1 and 4096' })
  @Max(4096, { message: 'capacity must be between 1 and 4096' })
  capacity?: number | null;

  /**
   * Public, or only with an invitation
   * @example "public"
   */
  @IsOptional()
  @IsIn(VISIBILITIES, {
    message: `visibility must be one of: ${VISIBILITIES.join(', ')}`,
  })
  visibility?: (typeof VISIBILITIES)[number];

  /**
   * Open: registered at once; approval: an admin accepts each entry
   * @example "approval"
   */
  @IsOptional()
  @IsIn(REGISTRATION_MODES, {
    message: `registrationMode must be one of: ${REGISTRATION_MODES.join(', ')}`,
  })
  registrationMode?: (typeof REGISTRATION_MODES)[number];

  /**
   * What a team may bring: starters between the two, then substitutes
   * @example 5
   */
  @IsOptional()
  @IsInt({ message: 'teamMinStarters must be a whole number' })
  @Min(1, { message: 'teamMinStarters must be between 1 and 100' })
  @Max(100, { message: 'teamMinStarters must be between 1 and 100' })
  teamMinStarters?: number;

  /**
   * Most starters a team may bring
   * @example 5
   */
  @IsOptional()
  @IsInt({ message: 'teamMaxStarters must be a whole number' })
  @Min(1, { message: 'teamMaxStarters must be between 1 and 100' })
  @Max(100, { message: 'teamMaxStarters must be between 1 and 100' })
  teamMaxStarters?: number;

  /**
   * Most substitutes a team may bring
   * @example 2
   */
  @IsOptional()
  @IsInt({ message: 'teamMaxSubstitutes must be a whole number' })
  @Min(0, { message: 'teamMaxSubstitutes must be between 0 and 100' })
  @Max(100, { message: 'teamMaxSubstitutes must be between 0 and 100' })
  teamMaxSubstitutes?: number;
}
