import { IsString, Length } from 'class-validator';
import { Trim } from '../../common/trim.js';

export class UpdateProfileDto {
  @Trim()
  @IsString({ message: 'displayName must be a string' })
  @Length(2, 32, { message: 'displayName must be between 2 and 32 characters' })
  displayName: string;
}
