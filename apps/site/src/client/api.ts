import type { Refusal } from '@pooplessons/lessons';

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
    response = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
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
  remove: <T>(path: string) => call<T>('DELETE', path),
};

/** The words to show for anything thrown. */
export function said(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}
