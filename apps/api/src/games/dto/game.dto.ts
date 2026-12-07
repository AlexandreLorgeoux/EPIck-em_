import {
  IsIn,
  IsOptional,
  IsString,
  IsUrl,
  Length,
  MaxLength,
} from 'class-validator';
import { Trim } from '../../common/trim.js';

export const GAME_KINDS = ['esport', 'board_game', 'sport', 'other'] as const;
export type GameKindValue = (typeof GAME_KINDS)[number];

const LOGO_URL = {
  protocols: ['https', 'http'],
  require_protocol: true,
};

export class CreateGameDto {
  @Trim()
  @IsString({ message: 'name must be a string' })
  @Length(2, 60, { message: 'name must be between 2 and 60 characters' })
  name: string;

  @IsOptional()
  @Trim()
  @IsString({ message: 'description must be a string' })
  @MaxLength(500, { message: 'description must be 500 characters or fewer' })
  description?: string;

  @IsIn(GAME_KINDS, {
    message: 'kind must be one of esport, board_game, sport, other',
  })
  kind: GameKindValue;

  // A link to an image: there is no file upload yet
  @IsOptional()
  @Trim()
  @IsUrl(LOGO_URL, {
    message: 'logoUrl must be a web address starting with https://',
  })
  @MaxLength(500, { message: 'logoUrl must be 500 characters or fewer' })
  logoUrl?: string;
}

// Every field optional; an empty description or logoUrl, or null,
// removes it
export class UpdateGameDto {
  @IsOptional()
  @Trim()
  @IsString({ message: 'name must be a string' })
  @Length(2, 60, { message: 'name must be between 2 and 60 characters' })
  name?: string;

  @IsOptional()
  @Trim()
  @IsString({ message: 'description must be a string' })
  @MaxLength(500, { message: 'description must be 500 characters or fewer' })
  description?: string | null;

  @IsOptional()
  @IsIn(GAME_KINDS, {
    message: 'kind must be one of esport, board_game, sport, other',
  })
  kind?: GameKindValue;

  @IsOptional()
  @Trim()
  @IsUrl(LOGO_URL, {
    message: 'logoUrl must be a web address starting with https://',
  })
  @MaxLength(500, { message: 'logoUrl must be 500 characters or fewer' })
  logoUrl?: string | null;
}
