import { IsNotEmpty, IsString, Length } from 'class-validator';

export class ChangePasswordDto {
  @IsString({ message: 'currentPassword must be a string' })
  @IsNotEmpty({ message: 'currentPassword is required' })
  currentPassword: string;

  // Same rule as sign-up: length only, never trimmed
  @IsString({ message: 'newPassword must be a string' })
  @Length(8, 128, {
    message: 'newPassword must be between 8 and 128 characters',
  })
  newPassword: string;
}
