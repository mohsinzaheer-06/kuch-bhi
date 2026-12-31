export interface AdminApiResult<T> {
  ok: boolean;
  status: number;
  data?: T;
  error?: string;
  retryAfterSeconds?: number;
  needsSetup?: boolean;
}

type UnauthorizedHandler = () => void;
type ClerkTokenGetter = () => Promise<string | null>;

let unauthorizedHandler: UnauthorizedHandler | null = null;
let clerkTokenGetter: ClerkTokenGetter | null = null;

export function setAdminUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  unauthorizedHandler = handler;
}

export function setAdminClerkTokenGetter(getter: ClerkTokenGetter | null): void {
  clerkTokenGetter = getter;
}

async function resolveClerkAuthHeader(): Promise<string | null> {
  if (!clerkTokenGetter) return null;
  try {
    const token = await clerkTokenGetter();
    return token && token.trim() ? `Bearer ${token.trim()}` : null;
  } catch {
    return null;
  }
}

export async function adminFetch<T>(
  url: string,
  options: RequestInit = {},
  config: { suppressUnauthorizedRedirect?: boolean } = {}
): Promise<AdminApiResult<T>> {
  const headers = new Headers(options.headers);
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (options.body && typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (!headers.has('Authorization')) {
    const authHeader = await resolveClerkAuthHeader();
    if (authHeader) {
      headers.set('Authorization', authHeader);
    }
  }

  try {
    const res = await fetch(url, {
      ...options,
      credentials: 'include',
      cache: 'no-store',
      headers,
    });

    const rawText = await res.text();
    let payload: Record<string, unknown> | null = null;
    if (rawText) {
      try {
        const parsed: unknown = JSON.parse(rawText);
        if (parsed && typeof parsed === 'object') {
          payload = parsed as Record<string, unknown>;
        }
      } catch {
        payload = null;
      }
    }

    if (res.status === 401 && !config.suppressUnauthorizedRedirect && unauthorizedHandler) {
      unauthorizedHandler();
    }

    if (!res.ok) {
      let fallbackMsg = `Request failed (${res.status}).`;
      if (res.status === 400) fallbackMsg = 'Please check the entered details and try again.';
      else if (res.status === 401) fallbackMsg = 'Invalid email or password.';
      else if (res.status === 403) fallbackMsg = 'You do not have permission to perform this action.';
      else if (res.status === 405) {
        fallbackMsg =
          'The API route is not responding to POST requests (HTTP 405). Ensure /api/* is routed to the serverless API handler on Vercel.';
      } else if (res.status === 429) {
        fallbackMsg = 'Too many attempts. Please wait a moment and try again.';
      } else if (res.status === 503) {
        fallbackMsg =
          'Administrator authentication is not fully configured on the server. Check your environment variables.';
      } else if (res.status >= 500) {
        fallbackMsg = 'A server error occurred while processing your request. Please try again.';
      }
      return {
        ok: false,
        status: res.status,
        error:
          (payload && typeof payload.error === 'string' && payload.error) ||
          fallbackMsg,
        retryAfterSeconds:
          payload && typeof payload.retryAfterSeconds === 'number'
            ? payload.retryAfterSeconds
            : undefined,
        needsSetup: Boolean(payload && payload.needsSetup),
      };
    }

    if (!payload && rawText.trim().startsWith('<')) {
      return {
        ok: false,
        status: 502,
        error: 'The server returned an HTML page instead of an API response. Verify /api/* serverless routing.',
      };
    }

    return {
      ok: true,
      status: res.status,
      data: (payload as unknown) as T,
    };
  } catch {
    return {
      ok: false,
      status: 0,
      error: 'Unable to reach the server. Please check your connection and try again.',
    };
  }
}

export interface UploadedMediaResponse {
  url: string;
  bytes: number;
  mimeType: string;
  kind: 'image' | 'video';
  storage?: 'local' | 'cloudinary';
}

export function uploadAdminMedia(
  file: File,
  kind: 'image' | 'video',
  onProgress?: (percent: number) => void
): Promise<AdminApiResult<UploadedMediaResponse>> {
  return new Promise((resolve) => {
    void (async () => {
      const authHeader = await resolveClerkAuthHeader();
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/admin/upload-media', true);
      xhr.withCredentials = true;
      xhr.setRequestHeader('X-Requested-With', 'XMLHttpRequest');
      xhr.setRequestHeader('x-media-kind', kind);
      xhr.setRequestHeader('x-file-name', encodeURIComponent(file.name));
      xhr.setRequestHeader('Content-Type', file.type || (kind === 'video' ? 'video/mp4' : 'image/jpeg'));
      if (authHeader) {
        xhr.setRequestHeader('Authorization', authHeader);
      }

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && onProgress) {
          onProgress(Math.round((event.loaded / event.total) * 100));
        }
      };

      xhr.onload = () => {
        let payload: Record<string, unknown> | null = null;
        try {
          payload = xhr.responseText ? JSON.parse(xhr.responseText) : null;
        } catch {
          payload = null;
        }

        if (xhr.status === 401 && unauthorizedHandler) {
          unauthorizedHandler();
        }

        if (xhr.status >= 200 && xhr.status < 300) {
          resolve({
            ok: true,
            status: xhr.status,
            data: payload as unknown as UploadedMediaResponse,
          });
        } else {
          resolve({
            ok: false,
            status: xhr.status,
            error:
              (payload && typeof payload.error === 'string' && payload.error) ||
              `Upload failed (${xhr.status})`,
          });
        }
      };

      xhr.onerror = () => {
        resolve({
          ok: false,
          status: 0,
          error: 'Network error while uploading media file.',
        });
      };

      xhr.send(file);
    })();
  });
}
