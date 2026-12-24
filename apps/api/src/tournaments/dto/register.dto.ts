import { ApiSchema } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, Length } from 'class-validator';

// Named apart from the account sign-up body in the OpenAPI document
@ApiSchema({ name: 'TournamentRegisterDto' })
export class RegisterDto {
  /**
   * The team the captain registers; left out in a solo tournament
   * @example "0190a7c0-1a2b-7c3d-8e4f-5a6b7c8d9e0f"
   */
  @IsOptional()
  @IsUUID('all', { message: 'teamId must be a valid UUID' })
  teamId?: string;

  /**
   * The secret of an invitation link, for an invite-only tournament
   * @example "Vx3kQ9pL2mN8rT5w"
   */
  @IsOptional()
  @IsString({ message: 'inviteToken must be a string' })
  @Length(1, 200, {
    message: 'inviteToken must be between 1 and 200 characters',
  })
  inviteToken?: string;
}
