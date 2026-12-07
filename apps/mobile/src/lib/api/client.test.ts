import { ApiError, apiGet } from './client';

const jsonResponse = (body: unknown, init: ResponseInit = {}) =>
  ({
    ok: init.status ? init.status < 400 : true,
    status: init.status ?? 200,
    json: async () => body,
  }) as Response;

describe('apiGet', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('reads JSON from the API', async () => {
    const fetchMock = jest.fn().mockResolvedValue(jsonResponse([{ id: 't1' }]));
    global.fetch = fetchMock as unknown as typeof fetch;

    await expect(apiGet('/tournaments')).resolves.toEqual([{ id: 't1' }]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain('/tournaments');
  });

  it('writes query parameters', async () => {
    const fetchMock = jest.fn().mockResolvedValue(jsonResponse({}));
    global.fetch = fetchMock as unknown as typeof fetch;

    await apiGet('/tournaments/t1/leaderboard', {
      query: { page: 2, pageSize: 20, ignored: undefined },
    });

    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain('page=2');
    expect(url).toContain('pageSize=20');
    expect(url).not.toContain('ignored');
  });

  it('turns an API error into an ApiError with its status', async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValue(
        jsonResponse({ message: 'Tournoi introuvable' }, { status: 404 }),
      ) as unknown as typeof fetch;

    await expect(apiGet('/tournaments/nope')).rejects.toMatchObject({
      name: 'ApiError',
      status: 404,
      message: 'Tournoi introuvable',
    });
  });

  it('explains a network failure in French', async () => {
    global.fetch = jest
      .fn()
      .mockRejectedValue(new TypeError('Network request failed')) as unknown as typeof fetch;

    await expect(apiGet('/tournaments')).rejects.toBeInstanceOf(ApiError);
    await expect(apiGet('/tournaments')).rejects.toThrow(
      'Impossible de joindre l’API',
    );
  });
});
