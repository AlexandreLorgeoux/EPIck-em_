import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import { SourceError } from '../source-error.js';
import { StartggHttpApi } from './startgg-api.js';

const TOKEN = 'token-inventé-pour-les-tests-0123456789';

const answer = (status: number, body: unknown) =>
  ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  }) as Response;

describe('StartggHttpApi', () => {
  const api = new StartggHttpApi();
  const fetchMock = jest.fn<typeof fetch>();
  const realFetch = globalThis.fetch;
  const realToken = process.env.STARTGG_API_TOKEN;

  beforeEach(() => {
    globalThis.fetch = fetchMock;
    fetchMock.mockReset();
    process.env.STARTGG_API_TOKEN = TOKEN;
  });

  afterEach(() => {
    globalThis.fetch = realFetch;
    if (realToken === undefined) delete process.env.STARTGG_API_TOKEN;
    else process.env.STARTGG_API_TOKEN = realToken;
  });

  const failure = async () => {
    try {
      await api.query('query { x }', {});
    } catch (error) {
      return error as SourceError;
    }
    throw new Error('it did not fail');
  };

  it('is not configured without a token, and does not call start.gg', async () => {
    delete process.env.STARTGG_API_TOKEN;
    expect(api.configured()).toBe(false);
    expect((await failure()).code).toBe('not_configured');
    expect(fetchMock).not.toHaveBeenCalled();
    process.env.STARTGG_API_TOKEN = '   ';
    expect(api.configured()).toBe(false);
  });

  it('sends the token to start.gg only, in the Authorization header', async () => {
    fetchMock.mockResolvedValue(answer(200, { data: { ok: 1 } }));
    expect(api.configured()).toBe(true);
    expect(await api.query('query { x }', { a: 1 })).toEqual({ ok: 1 });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.start.gg/gql/alpha');
    expect(init?.headers).toMatchObject({ Authorization: `Bearer ${TOKEN}` });
    expect(init?.body as string).toBe(
      JSON.stringify({ query: 'query { x }', variables: { a: 1 } }),
    );
    expect(init?.body as string).not.toContain(TOKEN);
  });

  it.each([
    [401, 'refused'],
    [403, 'refused'],
    [429, 'rate_limited'],
    [500, 'unreachable'],
  ] as const)(
    'says what status %i means, without the token',
    async (status, code) => {
      fetchMock.mockResolvedValue(answer(status, {}));
      const error = await failure();
      expect(error.code).toBe(code);
      expect(JSON.stringify(error.getResponse())).not.toContain(TOKEN);
      expect(error.message).not.toContain(TOKEN);
    },
  );

  it('says start.gg did not answer when the network fails', async () => {
    fetchMock.mockRejectedValue(
      new Error(`connect failed with Bearer ${TOKEN}`),
    );
    const error = await failure();
    expect(error.code).toBe('unreachable');
    expect(JSON.stringify(error.getResponse())).not.toContain(TOKEN);
  });

  it('hides the token if start.gg echoes it in an error', async () => {
    fetchMock.mockResolvedValue(
      answer(200, { errors: [{ message: `bad token ${TOKEN}` }] }),
    );
    const error = await failure();
    expect(error.code).toBe('refused');
    expect(error.message).toContain('bad token ***');
    expect(error.message).not.toContain(TOKEN);
  });

  it('never writes the token to the logs', async () => {
    const spies = (['log', 'warn', 'error', 'debug'] as const).map((m) =>
      jest.spyOn(console, m).mockImplementation(() => undefined),
    );
    fetchMock.mockResolvedValue(answer(401, {}));
    await failure();
    fetchMock.mockRejectedValue(new Error(TOKEN));
    await failure();
    for (const spy of spies) {
      expect(JSON.stringify(spy.mock.calls)).not.toContain(TOKEN);
      spy.mockRestore();
    }
  });
});
