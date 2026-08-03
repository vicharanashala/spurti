// Thin API client: attaches the access token, and transparently refreshes it once on a
// 401 before failing. All app code calls api()/tokenStore instead of fetch directly.
const ACCESS = 'spengine_access';
const REFRESH = 'spengine_refresh';

export const tokenStore = {
  get access() {
    return localStorage.getItem(ACCESS);
  },
  get refresh() {
    return localStorage.getItem(REFRESH);
  },
  set({ accessToken, refreshToken }) {
    if (accessToken) localStorage.setItem(ACCESS, accessToken);
    if (refreshToken) localStorage.setItem(REFRESH, refreshToken);
  },
  clear() {
    localStorage.removeItem(ACCESS);
    localStorage.removeItem(REFRESH);
  },
};

async function raw(path, { method = 'GET', body, token } = {}) {
  const res = await fetch('/api' + path, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { res, data };
}

// Multipart upload (CSV imports). Lets the browser set the multipart boundary; attaches auth.
export async function apiUpload(path, formData) {
  const res = await fetch('/api' + path, {
    method: 'POST',
    headers: { ...(tokenStore.access ? { Authorization: 'Bearer ' + tokenStore.access } : {}) },
    body: formData,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `HTTP ${res.status}`);
    err.status = res.status;
    err.details = data.details;
    throw err;
  }
  return data;
}

export async function api(path, opts = {}) {
  const withAuth = opts.auth !== false;
  let { res, data } = await raw(path, { ...opts, token: withAuth ? tokenStore.access : undefined });

  if (res.status === 401 && withAuth && tokenStore.refresh) {
    const r = await raw('/auth/refresh', { method: 'POST', body: { refreshToken: tokenStore.refresh } });
    if (r.res.ok && r.data.accessToken) {
      tokenStore.set({ accessToken: r.data.accessToken });
      ({ res, data } = await raw(path, { ...opts, token: r.data.accessToken }));
    }
  }

  if (!res.ok) {
    const err = new Error(data.error || `HTTP ${res.status}`);
    err.status = res.status;
    err.details = data.details;
    throw err;
  }
  return data;
}
