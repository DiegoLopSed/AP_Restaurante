import { getBackendApiBase } from '../lib/publicPath';

const DEFAULT_TIMEOUT_MS = 15000;

function resolveApiBase() {
  const raw = getBackendApiBase();
  return raw.endsWith('/') ? raw.slice(0, -1) : raw;
}

async function request(path, { method = 'GET', headers, body, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const apiBase = resolveApiBase();
  const url = `${apiBase}${path.startsWith('/') ? '' : '/'}${path}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const token = localStorage.getItem('ap_restaurante_token');

    const res = await fetch(url, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : null),
        ...(token ? { Authorization: `Bearer ${token}` } : null),
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    const text = await res.text();
    let data;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { success: false, message: 'Respuesta no es JSON', raw: text };
    }

    if (!res.ok) {
      const msg = data?.message || `HTTP ${res.status}`;
      throw new Error(msg);
    }

    return data;
  } finally {
    clearTimeout(timeout);
  }
}

export const apiClient = {
  get: (path, options) => request(path, { ...options, method: 'GET' }),
  post: (path, body, options) => request(path, { ...options, method: 'POST', body }),
  put: (path, body, options) => request(path, { ...options, method: 'PUT', body }),
  patch: (path, body, options) => request(path, { ...options, method: 'PATCH', body }),
  del: (path, options) => request(path, { ...options, method: 'DELETE' }),
  resolveApiBase,
};

