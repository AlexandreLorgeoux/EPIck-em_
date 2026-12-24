import { IsOptional, IsUUID } from 'class-validator';

// One team, or one player, or neither for a link anyone can use once
export class InviteParticipantDto {
  /**
   * The invited team; leave out teamId and playerId for a single-use link
   * @example "0190a7c0-1a2b-7c3d-8e4f-5a6b7c8d9e0f"
   */
  @IsOptional()
  @IsUUID('all', { message: 'teamId must be a valid UUID' })
  teamId?: string;

  /** The invited player, in a solo tournament */
  @IsOptional()
  @IsUUID('all', { message: 'playerId must be a valid UUID' })
  playerId?: string;
}
