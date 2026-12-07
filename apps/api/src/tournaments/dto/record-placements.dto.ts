import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Length,
} from 'class-validator';
import { Trim } from '../../common/trim.js';

const PLACEMENTS_SHAPE =
  'placements must give the place of each team, slot 1 first';

// Placements of an FFA lobby, as the admin reads them from the game:
// 1 for the winner. Checked by the service: each place once.
export class RecordPlacementsDto {
  @IsArray({ message: PLACEMENTS_SHAPE })
  @ArrayMinSize(2, { message: PLACEMENTS_SHAPE })
  @ArrayMaxSize(16, { message: PLACEMENTS_SHAPE })
  @IsInt({ each: true, message: 'each placement must be a whole number' })
  placements: number[];

  // Why the result changes: required to correct a lobby that has one
  @IsOptional()
  @Trim()
  @IsString({ message: 'reason must be a string' })
  @Length(3, 500, { message: 'reason must be between 3 and 500 characters' })
  reason?: string;
}
