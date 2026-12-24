import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsString, MaxLength } from 'class-validator';

export const IMPORT_FORMATS = ['csv', 'json'] as const;
export const MAX_IMPORT_CHARACTERS = 100_000;

// The file read by the browser, sent as text: nothing is stored until the
// admin confirms, and the same text is checked again then
export class ImportParticipantsDto {
  /** @example "csv" */
  @IsIn(IMPORT_FORMATS, {
    message: `format must be one of: ${IMPORT_FORMATS.join(', ')}`,
  })
  format: (typeof IMPORT_FORMATS)[number];

  /** The file as text (docs/import-participants.md) */
  // A JSDoc example cannot hold the line breaks of a CSV file
  @ApiProperty({
    example: 'team,tag,seed,player\nAlpha,ALP,1,nova\nBravo,BRV,2,vega',
  })
  @IsString({ message: 'content must be text' })
  @MaxLength(MAX_IMPORT_CHARACTERS, {
    message: `content must be at most ${MAX_IMPORT_CHARACTERS} characters`,
  })
  content: string;
}
