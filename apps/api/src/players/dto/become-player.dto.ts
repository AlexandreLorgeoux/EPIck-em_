import { IsString, Length } from 'class-validator';
import { Trim } from '../../common/trim.js';

export class BecomePlayerDto {
  @Trim()
  @IsString({ message: 'handle must be a string' })
  @Length(2, 32, { message: 'handle must be between 2 and 32 characters' })
  handle: string;
}
