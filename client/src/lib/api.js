let accessToken = null;
let refreshPromise = null;

export class ApiError extends Error {
  constructor(status, code, message, fields = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

/** Plain words for any failed request. */
export function mapClientError(err) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 'You appear to be offline. Check your connection and try again.';
  }
  if (err instanceof ApiError) {
    if (err.status === 401) {
      return 'Your session expired. Please sign in again.';
    }
    if (err.status === 502) {
      return 'Upload failed. Please try again.';
    }
    if (err.status === 503) {
      return 'AI is temporarily unavailable. Please try again in a moment.';
    }
    return err.message || 'Something went wrong. Please try again.';
  }
  return 'Could not reach the server. Please try again.';
}

export function setAccessToken(token) {
  accessToken = token || null;
}

export function getAccessToken() {
  return accessToken;
}

async function parseErrorResponse(res) {
  try {
    const data = await res.json();
    if (data?.error) {
      return new ApiError(
        res.status,
        data.error.code || 'INTERNAL',
        data.error.message || 'Something went wrong.',
        data.error.fields || {},
      );
    }
  } catch {
    // Non-JSON response
  }
  return new ApiError(res.status, 'INTERNAL', 'Something went wrong. Please try again.');
}

export async function refreshAccessToken() {
  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async () => {
    try {
      const res = await fetch('/api/auth/refresh', {
        method: 'POST',
        credentials: 'include',
      });
      if (!res.ok) {
        setAccessToken(null);
        return null;
      }
      const data = await res.json();
      setAccessToken(data.accessToken);
      return data;
    } catch {
      setAccessToken(null);
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

/** Pass { as: 'blob' } for files. Everything else is read as JSON. */
export async function apiFetch(path, options = {}, _retried = false) {
  const { as = 'json', ...fetchOptions } = options;
  const headers = new Headers(options.headers || {});
  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`/api${path}`, {
    ...fetchOptions,
    headers,
    credentials: 'include',
  });

  const isAuthEndpoint =
    path.startsWith('/auth/login') ||
    path.startsWith('/auth/register') ||
    path.startsWith('/auth/refresh');

  if (res.status === 401 && !_retried && !isAuthEndpoint) {
    const refreshed = await refreshAccessToken();
    if (refreshed?.accessToken) {
      return apiFetch(path, options, true);
    }
  }

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  if (res.status === 204) {
    return null;
  }

  return as === 'blob' ? res.blob() : res.json();
}
