import type { Refusal } from '@pooplessons/lessons';
import { IN_APP, onServer, sessionHeaders } from './server';

/** What the server said when it said no. */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(onServer(path), {
      method,
      // A file is sent as it is, saying what kind it is; anything else is sent as JSON.
      headers: { ...(body === undefined ? {} : { 'content-type': body instanceof Blob ? body.type || 'application/octet-stream' : 'application/json' }), ...sessionHeaders() },
      body: body === undefined ? undefined : body instanceof Blob ? body : JSON.stringify(body),
      // An app's page is not the website's, so the website's cookie is not its to send.
      credentials: IN_APP ? 'omit' : 'same-origin',
    });
  } catch {
    throw new ApiError('offline', 'The site could not be reached. Check your connection and try again.', 0);
  }
  const answer = (await response.json().catch(() => null)) as (T & Partial<Refusal>) | null;
  if (!response.ok || answer === null) {
    throw new ApiError(answer?.code ?? 'failed', answer?.message ?? 'Something went wrong. Try again.', response.status);
  }
  return answer;
}

export const api = {
  get: <T>(path: string) => call<T>('GET', path),
  post: <T>(path: string, body?: unknown) => call<T>('POST', path, body ?? {}),
  put: <T>(path: string, body: unknown) => call<T>('PUT', path, body),
  remove: <T>(path: string) => call<T>('DELETE', path),
};

/** The words to show for anything thrown. */
export function said(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}
