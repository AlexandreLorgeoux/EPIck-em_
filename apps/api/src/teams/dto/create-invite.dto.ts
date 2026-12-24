import { IsInt, IsOptional, Max, Min } from 'class-validator';

export class CreateInviteDto {
  /**
   * How long the link works; a week when omitted
   * @example 7
   */
  @IsOptional()
  @IsInt({ message: 'expiresInDays must be a whole number' })
  @Min(1, { message: 'expiresInDays must be between 1 and 30' })
  @Max(30, { message: 'expiresInDays must be between 1 and 30' })
  expiresInDays?: number;
}
