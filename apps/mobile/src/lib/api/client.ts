import { Platform } from 'react-native';

// Native requests have no origin, so no CORS is involved. The Android
// emulator reaches the host machine through 10.0.2.2, not localhost; a
// physical device needs the machine's LAN address in EXPO_PUBLIC_API_URL.
const fallbackBaseUrl =
  Platform.OS === 'android' ? 'http://10.0.2.2:4000' : 'http://localhost:4000';

export const apiBaseUrl = (
  process.env.EXPO_PUBLIC_API_URL || fallbackBaseUrl
).replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type QueryValue = string | number | boolean | undefined;

function queryString(query?: Record<string, QueryValue>) {
  if (!query) return '';
  const parts = Object.entries(query)
    .filter(([, value]) => value !== undefined)
    .map(
      ([key, value]) =>
        `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`,
    );
  return parts.length ? `?${parts.join('&')}` : '';
}

const TIMEOUT_MS = 10_000;

// The API answers errors as { message: string | string[] }
async function errorMessage(res: Response) {
  try {
    const body = (await res.json()) as { message?: string | string[] };
    if (Array.isArray(body.message)) return body.message.join(' ');
    if (body.message) return body.message;
  } catch {
    // Not JSON: keep the generic message
  }
  return `L’API a répondu ${res.status}.`;
}

/**
 * Read from the public API.
 *
 *   const tournaments = await apiGet<Tournament[]>('/tournaments');
 */
export async function apiGet<T>(
  path: string,
  options: {
    query?: Record<string, QueryValue>;
    signal?: AbortSignal;
  } = {},
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const onAbort = () => controller.abort();
  options.signal?.addEventListener('abort', onAbort);

  try {
    const res = await fetch(`${apiBaseUrl}${path}${queryString(options.query)}`, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new ApiError(await errorMessage(res), res.status);
    }
    return (await res.json()) as T;
  } catch (caught) {
    if (caught instanceof ApiError) throw caught;
    if (options.signal?.aborted) throw caught;
    if (controller.signal.aborted) {
      throw new ApiError('L’API met trop de temps à répondre.');
    }
    throw new ApiError(
      'Impossible de joindre l’API. Vérifie ta connexion et réessaie.',
    );
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onAbort);
  }
}
