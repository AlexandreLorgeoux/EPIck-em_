import { IsString, Length } from 'class-validator';
import { Trim } from '../../common/trim.js';

export class SearchSourceDto {
  /**
   * A link to the tournament or to one of its events, or part of its name
   * @example "https://www.start.gg/tournament/coupe-test"
   */
  @Trim()
  @IsString({ message: 'query must be text' })
  @Length(3, 200, { message: 'query must be 3 to 200 characters' })
  query: string;
}

export class ImportEventDto {
  /**
   * The event, as the search named it (its `ref`)
   * @example "tournament/coupe-test/event/principal"
   */
  @Trim()
  @IsString({ message: 'ref must be text' })
  @Length(1, 200, { message: 'ref must be 1 to 200 characters' })
  ref: string;
}
