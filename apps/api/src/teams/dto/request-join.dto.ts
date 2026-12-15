import { IsUUID } from 'class-validator';

export class RequestJoinDto {
  @IsUUID('all', { message: 'teamId must be a valid UUID' })
  teamId: string;
}
