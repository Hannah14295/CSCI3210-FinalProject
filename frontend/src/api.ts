import { z } from 'zod';
import { apiUrl } from './config';

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function downloadRaceHistory(token: string): Promise<void> {
  let response: Response;
  try {
    response = await fetch(apiUrl('race-history/csv/'), {
      credentials: 'omit',
      // The endpoint returns a CSV file on success and JSON for API errors.
      headers: { Accept: '*/*', Authorization: `Token ${token}` },
    });
  } catch {
    throw new ApiError(0, 'Cannot reach the game server. Please try again.');
  }
  if (!response.ok) {
    const data: unknown = await response.json().catch(() => null);
    throw new ApiError(response.status, response.status >= 500
      ? 'The server could not export your history. Please try again.'
      : describeError(data || `Download failed (${response.status}).`));
  }
  if (!response.headers.get('Content-Type')?.includes('text/csv')) {
    throw new ApiError(0, 'The server returned an unexpected file. Please try again.');
  }
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = 'race-history.csv';
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function describeError(value: unknown): string {
  if (value instanceof Error) return value.message;
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(describeError).join(' ');
  if (value && typeof value === 'object') {
    return Object.entries(value).map(([key, message]) =>
      `${['detail', 'non_field_errors'].includes(key) ? '' : `${key}: `}${describeError(message)}`,
    ).join(' ');
  }
  return 'Something went wrong. Please try again.';
}

export async function request<T extends z.ZodType>(
  path: string, schema: T, token: string | null = null,
  options: { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown; signal?: AbortSignal } = {},
): Promise<z.infer<T>> {
  const url = apiUrl(path);
  let response: Response;
  try {
    response = await fetch(url, {
      method: options.method || 'GET', credentials: 'omit', signal: options.signal,
      headers: {
        Accept: 'application/json',
        ...(token ? { Authorization: `Token ${token}` } : {}),
        ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError(0, import.meta.env.DEV
      ? 'Cannot reach the backend. Check that Django is running on port 8000.'
      : 'Cannot reach the game server. It may be starting up; please try again shortly.');
  }
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(response.status, response.status >= 500
      ? 'The server could not finish this request. Please try again.'
      : describeError(data || `Request failed (${response.status}).`));
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw new ApiError(0, 'The server returned an unexpected response. Refresh and try again.');
  return parsed.data;
}
