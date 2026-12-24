import { IsUUID } from 'class-validator';

export class RequestJoinDto {
  /**
   * The team to ask to join
   * @example "0190a7c0-1a2b-7c3d-8e4f-5a6b7c8d9e0f"
   */
  @IsUUID('all', { message: 'teamId must be a valid UUID' })
  teamId: string;
}
