import { IsString, Length } from 'class-validator';
import { Trim } from '../../common/trim.js';

export class BecomePlayerDto {
  /**
   * The player's name in brackets and rankings
   * @example "kestrel"
   */
  @Trim()
  @IsString({ message: 'handle must be a string' })
  @Length(2, 32, { message: 'handle must be between 2 and 32 characters' })
  handle: string;
}
