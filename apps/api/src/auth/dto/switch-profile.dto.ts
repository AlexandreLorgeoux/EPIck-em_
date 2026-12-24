import { IsIn, IsNotEmpty, IsOptional, IsString } from 'class-validator';

// The three profiles of the subject; "spectator" is the account's base
export const PROFILES = ['spectator', 'player', 'admin'] as const;
export type ProfileName = (typeof PROFILES)[number];

export class SwitchProfileDto {
  /** @example "player" */
  @IsIn(PROFILES, {
    message: `profile must be one of: ${PROFILES.join(', ')}`,
  })
  profile: ProfileName;

  /** Only read when the admin profile is enabled for the first time */
  @IsOptional()
  @IsString({ message: 'password must be a string' })
  @IsNotEmpty({
    message: 'password is required to enable the admin profile',
  })
  password?: string;
}
