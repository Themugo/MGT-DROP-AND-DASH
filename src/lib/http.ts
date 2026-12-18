// Shared same-origin JSON client for every MGT portal.
//
// Security notes (Phase 8):
// * The browser never decides authorization. Hidden buttons and navigation are convenience only;
//   every action is re-authorized by the API and by PostgreSQL row-level security.
// * A 401 from any non-authentication endpoint means the server no longer recognises the session
//   (expired, idle timeout, revoked, account suspended). We broadcast SESSION_EXPIRED_EVENT so the
//   application shell can drop cached identity and protected views immediately.
// * A 403 is shown as a clear refusal and carries the server request id for support follow-up.

export const SESSION_EXPIRED_EVENT = 'mgt:session-expired';
export const SESSION_EXPIRED_MESSAGE = 'Your session has ended. Please sign in again to continue.';

export class ApiError extends Error {
  status: number;
  code?: string;
  requestId?: string;
  constructor(message: string, status: number, code?: string, requestId?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...options,
    credentials: 'same-origin',
    headers: { ...(options.body ? { 'content-type': 'application/json' } : {}), ...options.headers },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const requestId: string | undefined = data?.error?.request_id || response.headers.get('x-request-id') || undefined;
    if (response.status === 401 && !path.startsWith('/api/auth/')) {
      window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
      throw new ApiError(SESSION_EXPIRED_MESSAGE, 401, data?.error?.code, requestId);
    }
    if (response.status === 403) {
      const base = data?.error?.message || 'This action is not permitted for your account.';
      throw new ApiError(requestId ? `${base} (reference ${requestId.slice(0, 8)})` : base, 403, data?.error?.code, requestId);
    }
    throw new ApiError(data?.error?.message || `Request failed (${response.status})`, response.status, data?.error?.code, requestId);
  }
  return data as T;
}
