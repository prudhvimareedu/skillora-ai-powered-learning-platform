import axios from 'axios';

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

const TOKEN_KEY = 'skillora_access_token';
const REFRESH_KEY = 'skillora_refresh_token';

export const tokenStorage = {
  getAccess: () => localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY),
  getRefresh: () => localStorage.getItem(REFRESH_KEY) || sessionStorage.getItem(REFRESH_KEY),
  setTokens: (access, refresh, remember = true) => {
    const store = remember ? localStorage : sessionStorage;
    const other = remember ? sessionStorage : localStorage;
    other.removeItem(TOKEN_KEY);
    other.removeItem(REFRESH_KEY);
    if (access) store.setItem(TOKEN_KEY, access);
    if (refresh) store.setItem(REFRESH_KEY, refresh);
  },
  clear: () => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(REFRESH_KEY);
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(REFRESH_KEY);
  },
};

export const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
});

// Deduplicate identical concurrent GET requests (zero stale caching; removed on settle)
const inFlightGets = new Map();
const rawGet = api.get.bind(api);
api.get = (url, config = {}) => {
  if (config?.skipDedupe || config?.responseType) {
    return rawGet(url, config);
  }
  const key = `${url}?${JSON.stringify(config?.params || {})}`;
  if (inFlightGets.has(key)) {
    return inFlightGets.get(key);
  }
  const promise = rawGet(url, config).finally(() => {
    inFlightGets.delete(key);
  });
  inFlightGets.set(key, promise);
  return promise;
};

api.interceptors.request.use((config) => {
  const token = tokenStorage.getAccess();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let refreshPromise = null;

function isAuthRejection(status) {
  return status === 401 || status === 403;
}

/**
 * Single-flight refresh helper shared by Axios, SSE streaming, and file downloads.
 * Only clears stored tokens when the backend explicitly rejects the refresh session (401/403),
 * never on transient Render cold-start 5xx errors or network blips.
 */
export async function refreshAccessToken() {
  if (refreshPromise) return refreshPromise;
  const refresh = tokenStorage.getRefresh();
  if (!refresh) {
    return null;
  }

  refreshPromise = axios
    .post(
      `${API_BASE_URL}/api/auth/refresh`,
      { refresh_token: refresh },
      { withCredentials: true }
    )
    .then((res) => {
      const remember = Boolean(localStorage.getItem(REFRESH_KEY));
      tokenStorage.setTokens(res.data.access_token, res.data.refresh_token, remember);
      return res.data.access_token;
    })
    .catch((err) => {
      if (isAuthRejection(err?.response?.status)) {
        tokenStorage.clear();
      }
      throw err;
    })
    .finally(() => {
      refreshPromise = null;
    });

  return refreshPromise;
}

api.interceptors.response.use(
  (resp) => resp,
  async (error) => {
    const original = error.config;
    const url = original?.url || '';
    const skipRefresh =
      !original ||
      original._retry ||
      url.includes('/api/auth/login') ||
      url.includes('/api/auth/admin/login') ||
      url.includes('/api/auth/register') ||
      url.includes('/api/auth/refresh') ||
      url.includes('/api/auth/logout') ||
      url.includes('/api/auth/forgot-password') ||
      url.includes('/api/auth/reset-password');

    if (error.response?.status === 401 && !skipRefresh && tokenStorage.getRefresh()) {
      original._retry = true;
      try {
        const newToken = await refreshAccessToken();
        if (!newToken) return Promise.reject(error);
        original.headers = original.headers || {};
        original.headers.Authorization = `Bearer ${newToken}`;
        return api(original);
      } catch (refreshErr) {
        return Promise.reject(refreshErr);
      }
    }
    return Promise.reject(error);
  }
);

export function getErrorMessage(err, fallback = 'An unexpected error occurred.') {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    return detail.map((d) => d.msg || String(d)).join(', ');
  }
  if (err?.code === 'ERR_NETWORK' || err?.message === 'Network Error') {
    return 'Unable to reach the Skillora server. It may be waking up — please wait a few seconds and retry.';
  }
  return err?.message || fallback;
}

/**
 * Fetch wrapper with Bearer Authorization, credentials, and one automatic 401 token refresh retry.
 */
export async function authenticatedFetch(path, options = {}) {
  const makeRequest = (token) => {
    const headers = new Headers(options.headers || {});
    if (token) headers.set('Authorization', `Bearer ${token}`);
    return fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
      credentials: 'include',
    });
  };

  let res = await makeRequest(tokenStorage.getAccess());
  if (res.status === 401 && tokenStorage.getRefresh()) {
    try {
      const newToken = await refreshAccessToken();
      if (newToken) {
        res = await makeRequest(newToken);
      }
    } catch {
      // Fall through and return original 401 or let caller surface error
    }
  }
  return res;
}

async function parseFetchError(res, fallback) {
  try {
    const data = await res.json();
    if (typeof data?.detail === 'string') return data.detail;
  } catch {
    // ignore non-JSON body
  }
  return fallback || `Request failed (HTTP ${res.status})`;
}

/**
 * Download an authenticated file/export safely with automatic refresh and real error handling.
 */
export async function downloadAuthenticatedFile(path, fallbackFilename) {
  const res = await authenticatedFetch(path, { method: 'GET' });
  if (!res.ok) {
    const msg = await parseFetchError(res, `Download failed (HTTP ${res.status}).`);
    throw new Error(msg);
  }
  let filename = fallbackFilename;
  const cd = res.headers.get('Content-Disposition') || '';
  const match = cd.match(/filename\*?=(?:UTF-8''|")?([^";\r\n]+)"?/i);
  if (match && match[1]) {
    filename = decodeURIComponent(match[1].trim());
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/**
 * Helper for SSE streaming endpoints (POST with FormData or JSON)
 */
export async function streamSSE(path, { method = 'POST', body = null, onEvent }) {
  const res = await authenticatedFetch(path, { method, body });

  if (!res.ok) {
    const msg = await parseFetchError(res, `Request failed (HTTP ${res.status})`);
    throw new Error(msg);
  }

  if (!res.body) {
    throw new Error('Streaming response body is unavailable in this browser.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split('\n\n');
    buffer = parts.pop() || '';
    for (const part of parts) {
      const line = part.trim();
      if (!line.startsWith('data:')) continue;
      const jsonStr = line.slice(5).trim();
      if (!jsonStr) continue;
      try {
        onEvent(JSON.parse(jsonStr));
      } catch {
        // skip malformed chunk
      }
    }
  }
}
