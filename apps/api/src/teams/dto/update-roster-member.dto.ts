import { IsBoolean, IsOptional, IsString, Length } from 'class-validator';
import { Trim } from '../../common/trim.js';

export class UpdateRosterMemberDto {
  /**
   * Substitute rather than starter
   * @example true
   */
  @IsOptional()
  @IsBoolean({ message: 'isSubstitute must be true or false' })
  isSubstitute?: boolean;

  /**
   * Free text, shown on the roster
   * @example "Support"
   */
  @IsOptional()
  @Trim()
  @IsString({ message: 'role must be a string' })
  @Length(1, 32, { message: 'role must be between 1 and 32 characters' })
  role?: string;
}
