import { IsOptional, IsString, Length } from 'class-validator';
import { Trim } from '../../common/trim.js';

export class DuplicateTournamentDto {
  /**
   * The copy's name; "Copie de <source>" when left out
   * @example "Winter Cup 2027"
   */
  @IsOptional()
  @Trim()
  @IsString({ message: 'name must be a string' })
  @Length(3, 80, { message: 'name must be between 3 and 80 characters' })
  name?: string;
}
