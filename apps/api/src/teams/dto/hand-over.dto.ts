import { IsUUID } from 'class-validator';

export class HandOverDto {
  @IsUUID('all', { message: 'playerId must be a valid UUID' })
  playerId: string;
}
