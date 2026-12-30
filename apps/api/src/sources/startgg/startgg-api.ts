import { Injectable } from '@nestjs/common';
import { SourceError } from '../source-error.js';
import { node, text, type Node } from './startgg-mapping.js';

const ENDPOINT = 'https://api.start.gg/gql/alpha';
const TIMEOUT_MS = 15_000;

// The way to ask start.gg, apart so the connector can be tested without
// the network (the tests give it fixtures)
export abstract class StartggApi {
  abstract configured(): boolean;
  // The `data` of a GraphQL answer
  abstract query(
    query: string,
    variables: Record<string, unknown>,
  ): Promise<Node>;
}

// The token comes from the server's environment and goes nowhere else: not
// in a log, not in an error, not in a response
@Injectable()
export class StartggHttpApi extends StartggApi {
  private token() {
    return process.env.STARTGG_API_TOKEN?.trim() || null;
  }

  configured() {
    return this.token() !== null;
  }

  async query(query: string, variables: Record<string, unknown>) {
    const token = this.token();
    if (!token) {
      throw new SourceError(
        'not_configured',
        'The start.gg import is not configured on this server: STARTGG_API_TOKEN is missing',
      );
    }

    let response: Response;
    try {
      response = await fetch(ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new SourceError('unreachable', 'start.gg did not answer');
    }
    if (response.status === 429) {
      throw new SourceError(
        'rate_limited',
        'start.gg limits the requests: try again in a minute',
      );
    }
    if (response.status === 401 || response.status === 403) {
      throw new SourceError('refused', 'start.gg refused the server access');
    }
    if (!response.ok) {
      throw new SourceError(
        'unreachable',
        `start.gg answered with status ${response.status}`,
      );
    }

    const body = node(await response.json().catch(() => null));
    const errors = Array.isArray(body.errors) ? body.errors : [];
    if (errors.length) {
      const first = text(node(errors[0]).message) ?? 'unknown error';
      throw new SourceError(
        'refused',
        `start.gg refused the request: ${first.split(token).join('***').slice(0, 200)}`,
      );
    }
    return node(body.data);
  }
}
