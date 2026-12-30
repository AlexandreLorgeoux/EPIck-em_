import { HttpException, HttpStatus } from '@nestjs/common';
import type { SourceErrorCode } from './source-types.js';

const STATUS: Record<SourceErrorCode, HttpStatus> = {
  not_configured: HttpStatus.SERVICE_UNAVAILABLE,
  not_found: HttpStatus.NOT_FOUND,
  unreachable: HttpStatus.BAD_GATEWAY,
  refused: HttpStatus.BAD_GATEWAY,
  rate_limited: HttpStatus.TOO_MANY_REQUESTS,
};

// A source that cannot answer, as an API error the web app words in
// French from `code`. The message never holds the source's token.
export class SourceError extends HttpException {
  constructor(
    readonly code: SourceErrorCode,
    message: string,
  ) {
    super(
      {
        statusCode: STATUS[code],
        error: HttpStatus[STATUS[code]],
        message,
        code,
      },
      STATUS[code],
    );
  }
}
