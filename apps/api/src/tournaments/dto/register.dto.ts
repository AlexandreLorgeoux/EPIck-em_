import { IsOptional, IsString, IsUUID, Length } from 'class-validator';

export class RegisterDto {
  // The team the captain registers; left out in a solo tournament
  @IsOptional()
  @IsUUID('all', { message: 'teamId must be a valid UUID' })
  teamId?: string;

  // The secret of an invitation link, for an invite-only tournament
  @IsOptional()
  @IsString({ message: 'inviteToken must be a string' })
  @Length(1, 200, {
    message: 'inviteToken must be between 1 and 200 characters',
  })
  inviteToken?: string;
}
