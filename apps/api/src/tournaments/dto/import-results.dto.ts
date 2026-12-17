import { IsIn, IsString, MaxLength } from 'class-validator';
import {
  IMPORT_FORMATS,
  MAX_IMPORT_CHARACTERS,
} from './import-participants.dto.js';

// The results file read by the browser, sent as text: nothing is written
// until the admin confirms, and the same text is checked again then
export class ImportResultsDto {
  @IsIn(IMPORT_FORMATS, {
    message: `format must be one of: ${IMPORT_FORMATS.join(', ')}`,
  })
  format: (typeof IMPORT_FORMATS)[number];

  @IsString({ message: 'content must be text' })
  @MaxLength(MAX_IMPORT_CHARACTERS, {
    message: `content must be at most ${MAX_IMPORT_CHARACTERS} characters`,
  })
  content: string;
}
