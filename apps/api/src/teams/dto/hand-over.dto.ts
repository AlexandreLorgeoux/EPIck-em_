import { IsUUID } from 'class-validator';

export class HandOverDto {
  /**
   * The member who becomes captain
   * @example "0190a7c0-1a2b-7c3d-8e4f-5a6b7c8d9e0f"
   */
  @IsUUID('all', { message: 'playerId must be a valid UUID' })
  playerId: string;
}
