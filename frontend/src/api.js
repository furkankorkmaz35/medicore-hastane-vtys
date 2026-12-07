const API_BASE = '/api';

export async function apiRequest(path, { method = 'GET', role = 'rol_hastane_admin', body } = {}) {
  const headers = {
    'X-DB-Role': role,
  };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `HTTP ${res.status} hatası`);
    err.status = res.status;
    err.pgCode = data.pgCode;
    err.constraint = data.constraint;
    err.detail = data.detail;
    throw err;
  }
  return data;
}
