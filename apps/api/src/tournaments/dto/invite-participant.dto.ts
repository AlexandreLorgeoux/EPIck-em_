import { IsOptional, IsUUID } from 'class-validator';

// One team, or one player, or neither for a link anyone can use once
export class InviteParticipantDto {
  @IsOptional()
  @IsUUID('all', { message: 'teamId must be a valid UUID' })
  teamId?: string;

  @IsOptional()
  @IsUUID('all', { message: 'playerId must be a valid UUID' })
  playerId?: string;
}
